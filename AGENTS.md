# Solfa Studio

This project is separate from NMRwise. Work only in this project for music-app changes.

- Start: `npm.cmd start` (http://localhost:3100). Node 22+, no application dependencies.
- Check: `npm.cmd test` and `npm.cmd run check`.
- Preserve the original UCENTH source and license under `vendor/ucenth`; adapt new behavior in the top-level application.
- AI responses are proposals. Do not remove the review gate before playback.
- Never substitute a known song from memory for actual transcription.
- Never silently fall back from local analysis to a cloud provider.
- `.env` contains server-side credentials and must not be committed or served.
- This is a local prototype. Do not expose the current server publicly.
- Durations are quarter-note units even in 6/8. Minor uses do-based movable solfa.
- The staff is a lightweight hand-rolled engraver, not a complete notation engine. Keep this limitation explicit: it handles ties, simple triplets, one pickup bar, repeats/endings and a single D.C./D.S. jump; other tuplets, grace notes, multiple voices and multiple jumps are not engraved. Oboe and bassoon have no fingering chart.
