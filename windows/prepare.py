"""Package only the Windows copy; leave standalone Yeflo.html untouched."""
from pathlib import Path
from PIL import Image
import json
import sys
import re

root = Path(__file__).resolve().parent.parent
win = root / 'windows'
Image.open(root / 'logo.png').save(win / 'Yeflo.ico',sizes=[(i,i) for i in (16,24,32,48,64,128,256)])
page = (root / 'dist/Yeflo.html').read_text(encoding='utf8')
bridge = (win / 'bridge.js').read_text(encoding='utf8')
out = win / 'web'
out.mkdir(exist_ok=True)
def defer(match):
    (out / match[1]).write_text(match[2], encoding='utf8', newline='')
    return '<script type="text/plain" id="'+match[1]+'"></script>'
page,count=re.subn(r'<script(?: type="text/plain")? id="(ocr-[a-z_]+)"(?: type="text/plain")?>(.*?)</script>',defer,page,flags=re.S)
assert count==9
page = page.replace("default-src 'none';", "default-src 'none'; connect-src https://data.yeflo.invalid;", 1)
page = page.replace('<script>const pdfjs=','<script>(()=>{\n'+bridge+'\nconst pdfjs=',1)
end = page.index('</script>',page.index('const pdfjs='))
probe = ''
if '--test' in sys.argv:
    page=page.replace('<body>', """<body><script>
    console.error=e=>document.title='error '+e
    window.addEventListener('error',e=>document.title='FAIL '+e.message+' line '+e.lineno)
    window.addEventListener('unhandledrejection',e=>document.title='FAIL '+e.reason)
    document.title='test '+navigator.userAgent
    </script>""",1)
    end = page.index('</script>',page.index('const pdfjs='))
    probe=(win/'probe.js').read_text(encoding='utf8')
page=page[:end]+"\nwindow.yefloCanClose=()=>!changed&&$('busy').hidden;\n"+probe+"\n})();"+page[end:]
(out / 'Yeflo.html').write_text(page, encoding='utf8', newline='')
print(json.loads((root / 'desktop/package.json').read_text())['version'])
