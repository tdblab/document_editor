# How the writing check engine was built

The app uses a changed copy of [Harper 3.2.0](https://github.com/Automattic/harper) (Apache License 2.0). Everything needed to build the same engine again is in this folder. You only need it if you want to change the engine; the app itself runs without it.

The official Harper comes with small trained models. Some of the text they learned from does not allow commercial use, so this copy leaves those models out. The model that tells nouns, verbs and other word types apart was trained again, using only [MASC](https://anc.org), a text collection that is free for any use. Noun phrases are found with a few simple rules, which need no training.

`tagger.json` is the finished word type model. `changes.patch` holds every change made to Harper's source code.

## Building it again

You need Python, Rust with the `wasm32-unknown-unknown` target, `wasm-bindgen` 0.2.129, `wasm-opt` and `esbuild`.

```
# 1. Train the word type model (or skip this and use tagger.json as it is).
#    Put the tagged MASC texts in a folder called masc_tagged first.
python3 1_prepare_words.py
rustc -O 2_train.rs -o train && ./train 108

# 2. Get Harper 3.2.0, apply the changes, remove the old models.
curl -L https://github.com/Automattic/harper/archive/refs/tags/v3.2.0.tar.gz | tar xz
patch -d harper-3.2.0 -p1 < changes.patch
rm -r harper-3.2.0/harper-brill/{finished_chunker,trained_chunker_model.json,trained_tagger_model.json}
rm harper-3.2.0/harper-pos-utils/src/chunker/burn_chunker.rs
python3 3_touch_up.py        # after training, or: cp tagger.json harper-3.2.0/harper-brill/

# 3. Build and pack it.
(cd harper-3.2.0 && cargo build --release --target wasm32-unknown-unknown -p harper-wasm --no-default-features)
wasm-bindgen --target web --out-name h --out-dir bg harper-3.2.0/target/wasm32-unknown-unknown/release/harper_wasm.wasm
wasm-opt -O2 --strip-debug --enable-bulk-memory --enable-reference-types --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals --enable-multivalue bg/h_bg.wasm -o h.wasm
cp bg/h.js h.mjs && echo "export * as W from './h.mjs';" > glue.mjs
python3 4_pack.py ../../lib
```

Harper's own test suite has 6,981 tests that normally run. This copy passes 6,961 of them. The other 20 are mostly mistakes that the smaller model no longer catches.
