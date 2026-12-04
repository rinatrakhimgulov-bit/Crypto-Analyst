import hashlib, json, os, pathlib, subprocess, zipfile
base=pathlib.Path("research/b7-checkpoint")
manifest=json.loads((base/"manifest.json").read_text())
dest=base/"archives"
dest.mkdir(exist_ok=True)
api=os.environ["GITHUB_API_URL"]+"/repos/"+os.environ["GITHUB_REPOSITORY"]+"/actions/"
token=os.environ["GH_TOKEN"]
saved=[]
def get(endpoint, filename):
    p=dest/filename
    subprocess.run(["curl","--fail","--silent","--show-error","--location","--retry","3","--max-time","180","-H","Authorization: Bearer "+token,"-H","Accept: application/vnd.github+json",api+endpoint,"-o",str(p)],check=True)
    with zipfile.ZipFile(p) as z:
        assert z.testzip() is None, filename
    assert p.stat().st_size < 95*1024*1024, filename
    saved.append({"file":filename,"bytes":p.stat().st_size,"sha256":hashlib.sha256(p.read_bytes()).hexdigest()})
for run in manifest["runs"]:
    for aid in run["artifacts"]:
        get(f"artifacts/{aid}/zip",f"artifact-{aid}.zip")
    get(f"runs/{run['run']}/logs",f"run-{run['run']}-logs.zip")
(dest/"SHA256.json").write_text(json.dumps(saved,indent=2))
print(f"Verified {len(saved)} ZIP archives")
