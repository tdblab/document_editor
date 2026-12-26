# Small hand-written touches on top of the trained tagger: indefinite pronouns, and a few adjectives after "too".
import json
d=json.load(open('tagger.json')); m=d['base']['mapping']
for a in('any','every','some','no'):
    for b in('one','body','thing'):
        if a+b!='noone': m[a+b]='PRON'
m['complicated']='ADJ'
for w in('close','open','clean','clear'): d['patches'].append({"from":"VERB","to":"ADJ","criteria":{"Combined":{"a":{"WordIs":{"relative":0,"word":w}},"b":{"Combined":{"a":{"WordIs":{"relative":-1,"word":"too"}},"b":{"WordIsTaggedWith":{"relative":0,"is_tagged":"VERB"}}}}}}})
json.dump(d,open('harper-3.2.0/harper-brill/tagger.json','w'),ensure_ascii=False,separators=(',',':'))
