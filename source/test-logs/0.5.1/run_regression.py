from concurrent.futures import ThreadPoolExecutor
import subprocess,pathlib
root=pathlib.Path('test-logs/0.5.1')
files=[p for p in pathlib.Path('tests').glob('*test.py') if p.name not in ['browser_test.py','terminal_stop_browser_test.py']]
def run(p):
 with (root/(p.stem+'.log')).open('w') as f:
  try: r=subprocess.run(['python',str(p)],stdout=f,stderr=subprocess.STDOUT,timeout=110); code=r.returncode
  except subprocess.TimeoutExpired: code=124
 (root/(p.stem+'.exit')).write_text(str(code))
with ThreadPoolExecutor(max_workers=2) as ex: list(ex.map(run,files))
