import os

APP_PATH = os.path.dirname(os.path.abspath(__file__))
APP_STORAGE = os.path.join(os.path.expanduser("~"), "solfa-studio")
MODEL_STORAGE = os.path.join(APP_STORAGE, "models")
IMAGE_PATH = os.path.join(APP_STORAGE, "images")
XML_PATH = os.path.join(APP_STORAGE, "musicxml")

class AppData:
    hashes = {
        "segnet_308_int8.zip": "2c7ba2ad87a20f11b5122ce76cb244167ba67c2d0be962ac55f746f6ef03f377",
        "encoder_414_int8.zip": "69e2c54bf46bb8d48ee23bd8e8b90edb0da699c79a3ec118b310177ae6c48332",
        "decoder_414_int8.zip": "1d0c29a5be7b52a35dc6a1d1d43282e95ce1297e8de656540eecd3ee99201060",
    }
    download_sizes = {
        "segnet_308_int8.zip": 12454614,
        "encoder_414_int8.zip": 11266809,
        "decoder_414_int8.zip": 37189719,
    }

    def __init__(self) -> None:
        self.threads = max(1, min(4, os.cpu_count() or 2))
        self.homr_state = "Ready"
        self.homr_progress = 0
        self.download_progress = 0
        self.downloaded_assets = ""
        self.download_total = 0
        self.download_completed = 0
        self.download_total_bytes = 0
        self.download_completed_bytes = 0
        self.download_current_bytes = 0
        self.download_model = ""
        self.download_state = "idle"


appdata = AppData()
