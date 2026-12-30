import subprocess as sp, json, hashlib, pathlib
base='5321f3bb359ab4cd0e211a35ced8805ab134be8f'
pins=json.loads('[["features/date-guide/exclusions.json","8b55f9777bc38232f320e1dfbd3bb48acafb235e","1992082369f18d7619af7679831133f6a583ef9b"],["games/certified-restaurants/app.js","8c49fa52c82b290bbc01cb1218fe5322e03dda24","244abf1dfa7cd00ad6ed971780a7506b1c03e396"],["games/certified-restaurants/index.html","4ee202a8ce1bac39218be370576f8464cdd0b2c8","671590985b54c6ef68ceebdba21b691132c26fdc"],["games/certified-restaurants/official-busan-daegu-ulsan-slot59.json","1604afafa6dc0f87d23490a4d7a15f845fc4ef28","a3b92d17d1a38644bf8541b4c15380830274112e"],["games/certified-restaurants/official-incheon-daegu-slot58-59.json","430dd4a99dabca8ee17b018923ed77db55cda08c","a2f4e7d54ba0d3a2d21676a75c901eb555c454a7"],["games/certified-restaurants/registrations.js","ff0b30acd4543e8e2f7571528b2a560d2047c77e","68771489df7c44cb45bbbff6d47e79ebb48c7f8e"],["games/certified-restaurants/restaurants.json","378872e26ae499a66771aa80600b03a100f94380","cfe153920d3794e2b2406403155057fd67960717"],["games/certified-restaurants/sources.json","60b79d5be50e86c9bf20b1c2a5436c171f6e50d6","69c7b2ddd0f526496eb64d9b0c64986368265fab"],["ops/restaurant-region-audit-c2s59-20261231.json",null,"c504705cfbdddec50a6c5afb0f3434839c74a361"]]')
allowed={p for p,_,_ in pins}
def blob(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
def git(*a):return sp.check_output(['git',*a])
assert git('rev-parse','HEAD^').decode().strip()==base
for i,(p,inp,out) in enumerate(pins):
    f=json.loads(pathlib.Path(f'.github/restaurant-recovery-20261231/{i}.json').read_text(encoding='utf-8'))
    assert (f['path'],f['input'],f['output'])==(p,inp,out)
    path=pathlib.Path(p)
    if inp is None:
        assert not path.exists()
        old=b''
    else:
        old=git('show',base+':'+p)
        assert blob(old)==inp and path.read_bytes()==old
    s=old.decode('utf-8')
    last=len(s)
    for x,y,t in reversed(f['edits']):
        assert 0<=x<=y<=last
        s=s[:x]+t+s[y:]
        last=x
    new=s.encode('utf-8')
    assert blob(new)==out,p
    path.write_bytes(new)
    git('add','--',p)
    assert git('rev-parse',':'+p).decode().strip()==out
    print(p,inp,out)
assert set(git('diff','--cached','--name-only').decode().splitlines())==allowed
