import hashlib, json, pathlib, subprocess, os
BASE='b2c50ba10356d4ea4c571a51a798dd80d0260ce7'
BRANCH='recovery/restaurants-c2s58-20261228'
assert os.environ.get('GITHUB_REF')=='refs/heads/'+BRANCH
assert subprocess.check_output(['git','rev-parse','HEAD^']).decode().strip()==BASE
manifest=json.loads(pathlib.Path('.github/restaurant-recovery-20261228.json').read_text(encoding='utf8'))
assert manifest['base']==BASE
allowed=["features/date-guide/exclusions.json","games/certified-restaurants/app.js","games/certified-restaurants/index.html","games/certified-restaurants/official-seoul-junggu-slot58.json","games/certified-restaurants/registrations.js","games/certified-restaurants/restaurants.json","games/certified-restaurants/sources.json","ops/restaurant-region-audit-c2s58-20261228.json"]
assert [f['path'] for f in manifest['files']]==allowed
def blobhash(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
results=[]
for item in manifest['files']:
    p=pathlib.Path(item['path'])
    if item['input'] is None:
        assert not p.exists()
        b=b''
    else:
        b=p.read_bytes()
        assert blobhash(b)==item['input'],str(p)
    a=b.decode('utf8')
    previous=0
    for x,y,t in item['edits']:
        assert previous<=x<=y<=len(a) and isinstance(t,str)
        previous=y
    for x,y,t in reversed(item['edits']):
        a=a[:x]+t+a[y:]
    data=a.encode('utf8')
    assert blobhash(data)==item['output'],str(p)
    results.append((p,data,item['output']))
for p,data,sha in results:
    p.write_bytes(data)
    assert blobhash(p.read_bytes())==sha
    print(p,sha,len(data))
subprocess.run(['git','add','--',*allowed],check=True)
assert sorted(subprocess.check_output(['git','diff','--cached','--name-only']).decode().splitlines())==sorted(allowed)
