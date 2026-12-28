import subprocess as sp, json, hashlib, pathlib
base='c50add7713b24d45ad4ce9a6d4089ef8a9ea04e2'
m=json.loads(pathlib.Path('.github/restaurant-recovery-20261229.json').read_text(encoding='utf-8'))
allowed={'features/date-guide/exclusions.json','games/certified-restaurants/app.js','games/certified-restaurants/index.html','games/certified-restaurants/official-incheon-daegu-slot58-59.json','games/certified-restaurants/registrations.js','games/certified-restaurants/restaurants.json','games/certified-restaurants/sources.json','ops/restaurant-region-audit-c2s58-20261229.json'}
assert m['base']==base and {f['path'] for f in m['files']}==allowed and len(m['files'])==len(allowed)
def blob(b): return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
def git(*a): return sp.check_output(['git',*a])
assert git('rev-parse','HEAD^').decode().strip()==base
for f in m['files']:
    p=f['path']
    if f['input'] is None:
        assert not pathlib.Path(p).exists()
        old=b''
    else:
        old=git('show',base+':'+p)
        assert blob(old)==f['input'] and pathlib.Path(p).read_bytes()==old
    s=old.decode('utf-8')
    last=len(s)
    for x,y,t in reversed(f['edits']):
        assert 0<=x<=y<=last
        s=s[:x]+t+s[y:]
        last=x
    new=s.encode('utf-8')
    assert blob(new)==f['output'],p
    pathlib.Path(p).write_bytes(new)
    git('add','--',p)
    assert git('rev-parse',':'+p).decode().strip()==f['output']
    print(p,f['input'],f['output'])
assert set(git('diff','--cached','--name-only').decode().splitlines())==allowed
