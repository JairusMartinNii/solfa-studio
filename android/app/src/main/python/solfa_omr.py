import json
import os
import tempfile
import traceback


def _configure(storage_root):
    import globals

    globals.APP_STORAGE = os.path.join(storage_root, "homr")
    globals.MODEL_STORAGE = os.path.join(globals.APP_STORAGE, "models")
    globals.IMAGE_PATH = os.path.join(globals.APP_STORAGE, "images")
    globals.XML_PATH = os.path.join(globals.APP_STORAGE, "musicxml")
    for path in (globals.MODEL_STORAGE, globals.IMAGE_PATH, globals.XML_PATH):
        os.makedirs(path, exist_ok=True)


def get_status(storage_root):
    _configure(storage_root)
    from homr.main import check_for_missing_models

    missing = check_for_missing_models()
    return json.dumps(
        {
            "available": True,
            "modelsReady": not missing,
            "missingModels": len(missing),
        }
    )


def get_download_progress(storage_root):
    _configure(storage_root)
    from globals import appdata

    total = appdata.download_total
    percent = 100 if appdata.download_state == "complete" else 0
    if appdata.download_total_bytes:
        percent = round(
            100
            * (appdata.download_completed_bytes + appdata.download_current_bytes)
            / appdata.download_total_bytes
        )
    return json.dumps(
        {
            "percent": min(100, percent),
            "completed": appdata.download_completed,
            "total": total,
            "completedBytes": appdata.download_completed_bytes
            + appdata.download_current_bytes,
            "totalBytes": appdata.download_total_bytes,
            "model": appdata.download_model,
            "state": appdata.download_state,
        }
    )


def download_models(storage_root):
    _configure(storage_root)
    from globals import appdata
    from homr.main import check_for_missing_models, download_weights

    appdata.download_state = "checking"
    error, message = download_weights()
    missing = check_for_missing_models()
    if error or missing:
        appdata.download_state = "error"
        raise RuntimeError(message or "The offline model download did not complete.")
    appdata.download_state = "complete"
    return get_status(storage_root)


def transcribe_image(storage_root, image_path):
    stage = "initializing on-device transcription"
    output_path = None
    try:
        _configure(storage_root)
        stage = "loading the score reader"
        from homr.main import check_for_missing_models, homr

        stage = "checking downloaded model files"
        missing = check_for_missing_models()
        if missing:
            raise RuntimeError("Download the offline models first.")

        stage = "preparing score recognition"
        descriptor, output_path = tempfile.mkstemp(
            suffix=".musicxml", dir=os.path.dirname(image_path)
        )
        os.close(descriptor)
        stage = "running score recognition"
        homr(image_path, output_path)
        stage = "reading the MusicXML result"
        with open(output_path, encoding="utf-8") as result:
            return result.read()
    except Exception as error:
        traceback.print_exc()
        raise RuntimeError(
            f"{stage} failed ({type(error).__name__}): {error}"
        ) from error
    finally:
        if output_path and os.path.exists(output_path):
            os.remove(output_path)
