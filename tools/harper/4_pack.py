# Packs the built engine into two plain scripts the app can load.
import subprocess,gzip,base64
subprocess.run(['npx','esbuild','entry.mjs','--bundle','--format=iife','--minify','--define:import.meta.url="x"','--outfile=glue.js','--external:fs','--log-level=error'],check=True)
g=open('glue.js').read().strip()
A=__import__('sys').argv[1].rstrip('/')+'/'  # the app's lib folder
head='/* Harper 3.2.0, an English grammar checker that runs on this computer. Apache License 2.0, (c) Elijah Potter, Automattic and contributors. Changed for this app (new word-type model trained on MASC, simpler phrase finder, no thesaurus) and repackaged as a plain script. Notices: THIRD-PARTY-NOTICES.md */\n'
open(A+'harper.js','w').write(head+'DE.harperGlue = function () {\n'+g+'\n};\n')
d=base64.b64encode(gzip.compress(open('h.wasm','rb').read(),9,mtime=0)).decode()
open(A+'harper-data.js','w').write(head.replace('Changed for this app (new word-type model trained on MASC, simpler phrase finder, no thesaurus) and repackaged as a plain script','This file is its rules and word lists, compressed')+'DE.harperData = "'+d+'";\n')
print(len(g),len(d))
