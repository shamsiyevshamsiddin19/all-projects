"""Package the unpacked Chrome extension for download from Yordamchi."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

SITE = Path(__file__).resolve().parents[1]
SOURCE = SITE / "tools" / "youtube-dictation-extension"
DESTINATION = SITE / "downloads" / "yordamchi-youtube-diktanti.zip"


if __name__ == "__main__":
    DESTINATION.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(DESTINATION, "w", compression=ZIP_DEFLATED) as archive:
        for file in sorted(SOURCE.iterdir()):
            if file.suffix in {".css", ".html", ".js", ".json", ".md", ".png"}:
                archive.write(file, f"yordamchi-youtube-diktanti/{file.name}")
    print(DESTINATION)
