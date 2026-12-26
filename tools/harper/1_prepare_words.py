# MASC (free for any use) -> words with universal part-of-speech tags. The mapping below was written for this project.
import glob,re,random
BE={'be','is','are','was','were','am','been','being',"'s","'re","'m",'ai'}; HV={'have','has','had',"'ve","'d",'having'}; DO={'do','does','did'}
SUB={'because','if','although','though','while','whereas','unless','whether','that','cause','lest','once'}; MAY={'before','after','until','till','since','as','than','so','like','except','for'}
FIN={'VBD','VBP','VBZ','MD'}
def conv(s):
    n=len(s); out=[]
    def nxt(i,skip=('RB','RBR','RBS','PRP','DT_')):
        j=i+1
        while j<n and (s[j][1] in skip): j+=1
        return s[j] if j<n else ('','')
    for i,(w,t) in enumerate(s):
        l=w.lower(); n1=s[i+1] if i+1<n else ('',''); p1=s[i-1] if i else ('','')
        if t in('NN','NNS'): u='NOUN'
        elif t in('NNP','NNPS'): u='PROPN' if re.search('[A-Za-z]',w) else 'SYM'
        elif t.startswith('JJ'): u='ADJ'
        elif t in('RB','RBR','RBS'): u='PART' if l in("n't",'not','nt') else 'ADV'
        elif t=='MD': u='AUX'
        elif t.startswith('VB'):
            x=nxt(i)
            if l in BE: u='VERB' if p1[0].lower()=='there' and p1[1]=='EX' else 'AUX'
            elif l in HV: u='AUX' if x[1] in('VBN','VBD') else 'VERB'
            elif l in DO: u='AUX' if x[1] in('VB','VBP') or nxt(i)[0].lower()=="n't" else 'VERB'
            else: u='VERB'
        elif t in('DT','PDT','WDT'):
            u='DET'
            if t=='WDT': u='DET' if l=='what' and n1[1] in('NN','NNS','JJ') else 'PRON'
            elif l in('this','that','these','those','all','some','any','both','each','either','neither','another') and n1[1] not in('NN','NNS','NNP','NNPS','JJ','JJR','JJS','CD','VBG','VBN','RB','DT','PRP$','``'): u='PRON'
            elif l in('this','that','these','those') and n1[1] in('RB','DT','PRP$'): u='PRON'
        elif t in('PRP','PRP$','WP','WP$','EX'): u='PRON'
        elif t=='WRB': u='ADV'
        elif t=='IN':
            u='ADP'
            if l in SUB: u='SCONJ' if l!='that' or n1[1] not in('NN',) else 'DET'
            elif l in MAY and n1[1] in('PRP','DT','NN','NNS','NNP','PRP$','EX','JJ'):
                for j in range(i+1,min(n,i+7)):
                    if s[j][1] in('.',',',':','CC','IN','WDT','WP'): break
                    if s[j][1] in FIN: u='SCONJ'; break
        elif t=='TO': u='PART' if nxt(i)[1] in('VB','VBP') else 'ADP'
        elif t=='CC': u='CCONJ'
        elif t=='CD': u='NUM'
        elif t=='UH': u='INTJ'
        elif t=='RP': u='ADP'
        elif t=='POS': u='PART'
        elif t in('SYM','$','#'): u='SYM'
        elif t in('.',',',':','(',')','``',"''",'"','-LRB-','-RRB-'): u='PUNCT'
        else: u='X'
        out.append([w,u])
    m=[]
    for w,u in out: # contractions are one word in ordinary text
        if m and re.fullmatch(r"(n['’]t|['’](ll|ve|re|d|m|s))",w,re.I) and re.search('[A-Za-z]$',m[-1][0]): m[-1][0]+=w
        elif m and w.lower()=='not' and m[-1][0].lower()=='can': m[-1][0]+=w
        else: m.append([w,u])
    return m
tr=open('train.tsv','w'); te=open('test.tsv','w'); random.seed(1); N=0
for f in sorted(glob.glob('masc_tagged/*/*.txt')+glob.glob('masc_tagged/*/*/*.txt')):
    if '/spam/' in f or 'spam' in f: pass
    for line in open(f,encoding='utf8',errors='ignore'):
        s=[tuple(x.rsplit('_',1)) for x in line.split() if '_' in x]
        s=[x for x in s if x[0]]
        if len(s)<3: continue
        m=conv(s); N+=len(m); o=tr if random.random()<.92 else te
        o.write('\n'.join('\t'.join(x) for x in m)+'\n\n')
print(N)
