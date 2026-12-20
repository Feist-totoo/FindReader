"""Download selected Project Gutenberg samples to a local, ignored directory."""
import argparse
import hashlib
import json
import pathlib
import time
import urllib.request
from zipfile import ZipFile

BOOKS = {
    23962: "西游记.txt", 24264: "红楼梦.txt", 23950: "三国演义.txt",
    23863: "水浒传.txt", 24032: "儒林外史.txt", 51828: "聊斋志异.txt",
    52323: "唐诗三百首.txt", 25288: "山海经.txt", 23864: "孙子兵法.txt",
    23839: "论语.epub", 11: "Alice in Wonderland.epub"
}
ROOT = pathlib.Path(__file__).resolve().parents[2] / "output" / "public-books"

def get(number, folder):
    path = folder / BOOKS[number]
    url = f"https://www.gutenberg.org/cache/epub/{number}/pg{number}{path.suffix}"
    if not path.exists():
        req = urllib.request.Request(url, headers={"User-Agent": "FindReader-sample-downloader/1.0"})
        with urllib.request.urlopen(req, timeout=50) as response:
            data = response.read(16 * 1024 * 1024 + 1)
        if len(data)>16*1024*1024 or not data:
            raise ValueError("Unexpected file size")
        if path.suffix==".txt" and b"GUTENBERG" not in data[:4096]:
            raise ValueError("Expected a Gutenberg text")
        if path.suffix==".epub":
            import io
            with ZipFile(io.BytesIO(data)) as epub:
                epub.getinfo("META-INF/container.xml")
        with path.open("xb") as fp:
            fp.write(data)
        time.sleep(2)
    return {"name":path.name, "url":url, "page":f"https://www.gutenberg.org/ebooks/{number}",
            "sha256":hashlib.sha256(path.read_bytes()).hexdigest()}

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--all", action="store_true", help="include all 11 books instead of the 3 demo titles")
    args=parser.parse_args()
    ROOT.mkdir(exist_ok=True,parents=True)
    records=[]
    for number in (list(BOOKS) if args.all else [23962,52323,23839]):
        record=get(number,ROOT)
        print(record["name"],record["sha256"])
        records.append(record)
    (ROOT/"sources.json").write_text(json.dumps(records,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
