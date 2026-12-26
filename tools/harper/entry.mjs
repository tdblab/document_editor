import { W } from './glue.mjs';
self.HARPER = { init: (b) => W.initSync({ module: b }), Linter: W.Linter, Language: W.Language };
