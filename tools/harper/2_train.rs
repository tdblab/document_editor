// Learns correction rules for a part-of-speech tagger (the method Eric Brill published in 1992). Written for this project.
use std::collections::HashMap; use std::fs;
const T:[&str;16]=["ADJ","ADP","ADV","AUX","CCONJ","DET","INTJ","NOUN","NUM","PART","PRON","PROPN","PUNCT","SCONJ","SYM","VERB"]; const NO:u8=255;
#[derive(Clone,PartialEq,Eq,Hash,Debug)] enum C{Tag(i8,u8),Any(i8,u8),Sand(u8,u8),Pair(u8,u8),Word(i8,u32,Box<C>)}
type S=(Vec<u32>,Vec<u8>); // words, right tags
fn at(t:&[u8],i:usize,r:i8)->u8{let j=i as isize+r as isize; if j<0||j as usize>=t.len(){NO}else{t[j as usize]}}
fn ok(c:&C,w:&[u32],t:&[u8],i:usize,v:&[String])->bool{match c{C::Tag(r,g)=>at(t,i,*r)==*g,C::Any(r,g)=>{let j=i as isize+*r as isize; if j<0{return false} let j=j as usize; (j.min(i)..j.max(i)).any(|k|k<t.len()&&t[k]==*g)}
 C::Sand(a,b)=>i>0&&at(t,i,-1)==*a&&at(t,i,1)==*b,C::Pair(a,b)=>at(t,i,1)==*a&&at(t,i,-2)==*b,
 C::Word(r,x,c)=>{let j=i as isize+*r as isize; if j<0||j as usize>=w.len(){return false} let y=w[j as usize]; (y==*x||{v[y as usize].chars().zip(v[*x as usize].chars()).all(|(a,b)|a==b)})&&ok(c,w,t,i,v)}}}
fn js(c:&C,v:&[String])->String{match c{C::Tag(r,g)=>format!("{{\"WordIsTaggedWith\":{{\"relative\":{r},\"is_tagged\":\"{}\"}}}}",T[*g as usize]),C::Any(r,g)=>format!("{{\"AnyWordIsTaggedWith\":{{\"max_relative\":{r},\"is_tagged\":\"{}\"}}}}",T[*g as usize]),
 C::Sand(a,b)=>format!("{{\"SandwichTaggedWith\":{{\"prev_word_tagged\":\"{}\",\"post_word_tagged\":\"{}\"}}}}",T[*a as usize],T[*b as usize]),
 C::Pair(a,b)=>format!("{{\"Combined\":{{\"a\":{},\"b\":{}}}}}",js(&C::Tag(1,*a),v),js(&C::Tag(-2,*b),v)),
 C::Word(r,x,c)=>format!("{{\"Combined\":{{\"a\":{{\"WordIs\":{{\"relative\":{r},\"word\":{:?}}}}},\"b\":{}}}}}",v[*x as usize],js(c,v))}}
fn read(p:&str,v:&mut Vec<String>,m:&mut HashMap<String,u32>)->Vec<S>{let mut o=vec![];let mut c:S=(vec![],vec![]);for l in fs::read_to_string(p).unwrap().lines(){if l.is_empty(){o.push(std::mem::take(&mut c));continue} let (w,t)=l.rsplit_once('\t').unwrap();let w=w.to_lowercase();let id=*m.entry(w.clone()).or_insert_with(||{v.push(w);v.len() as u32-1});c.0.push(id);c.1.push(T.iter().position(|x|*x==t).map(|x|x as u8).unwrap_or(NO));}o}
fn apply(p:&(u8,u8,C),s:&S,t:&mut Vec<u8>,v:&[String]){for i in 0..t.len(){if t[i]==p.0&&ok(&p.2,&s.0,t,i,v){t[i]=p.1}}}
fn acc(d:&[S],t:&[Vec<u8>])->(usize,usize){let(mut e,mut n)=(0,0);for(s,t)in d.iter().zip(t){for i in 0..t.len(){if s.1[i]!=NO&&t[i]!=NO{n+=1;if t[i]!=s.1[i]{e+=1}}}}(e,n)}
fn main(){let ep:usize=std::env::args().nth(1).unwrap().parse().unwrap();let(mut v,mut m)=(vec![],HashMap::new());let tr=read("train.tsv",&mut v,&mut m);let nt=v.len();let te=read("test.tsv",&mut v,&mut m);
 let mut f=vec![[0u32;16];v.len()];for s in &tr{for i in 0..s.0.len(){if s.1[i]!=NO{f[s.0[i] as usize][s.1[i] as usize]+=1}}}
 let base:Vec<u8>=f.iter().map(|x|{let(mut b,mut n)=(NO,0);for(i,c)in x.iter().enumerate(){if *c>n{n=*c;b=i as u8}}b}).collect();let _=nt;
 let init=|d:&[S]|->Vec<Vec<u8>>{d.iter().map(|s|s.0.iter().map(|w|base[*w as usize]).collect()).collect()};let mut a=init(&tr);let mut b=init(&te);let mut ps:Vec<(u8,u8,C)>=vec![];
 let tot:Vec<u32>=f.iter().map(|x|x.iter().sum()).collect();
 for e in 0..ep{let mut g:HashMap<(u8,u8,C),u32>=HashMap::new();
  for(s,t)in tr.iter().zip(&a){for i in 0..t.len(){let(x,y)=(t[i],s.1[i]);if x==NO||y==NO||x==y{continue}let mut c:Vec<C>=vec![];
   for r in -3i8..=3{if r!=0{let q=at(t,i,r);if q!=NO{c.push(C::Tag(r,q))}}} for r in [-3i8,-2,2,3]{for q in 0..16u8{let k=C::Any(r,q);if ok(&k,&s.0,t,i,&v){c.push(k)}}}
   let(p,n,p2)=(at(t,i,-1),at(t,i,1),at(t,i,-2));if p!=NO&&n!=NO{c.push(C::Sand(p,n))}if n!=NO&&p2!=NO{c.push(C::Pair(n,p2))}
   let k=c.len();for r in -1i8..=1{let j=i as isize+r as isize;if j<0||j as usize>=t.len(){continue}let w=s.0[j as usize];if tot[w as usize]<60{continue}for z in 0..k{c.push(C::Word(r,w,Box::new(c[z].clone())))}}
   for c in c{*g.entry((x,y,c)).or_insert(0)+=1}}}
  let mut bt:Vec<Vec<(u32,u16)>>=vec![vec![];16];let mut bw:HashMap<u32,Vec<(u32,u16)>>=HashMap::new();for(k,(s,t))in tr.iter().zip(&a).enumerate(){for i in 0..t.len(){if s.1[i]!=NO&&t[i]!=NO{bt[t[i] as usize].push((k as u32,i as u16));if tot[s.0[i] as usize]>=60{bw.entry(s.0[i]).or_default().push((k as u32,i as u16))}}}}
  let mut l:Vec<_>=g.into_iter().collect();l.sort_by(|a,b|b.1.cmp(&a.1).then_with(||format!("{:?}",a.0).cmp(&format!("{:?}",b.0))));let mut best=(0i64,None);
  for(p,c)in l.iter().take(40000){if (*c as i64)<=best.0{break}let mut net=0i64;let mut bad=0i64;let set=match &p.2{C::Word(0,w,_) if v[*w as usize].len()>3=>&bw[w],_=>&bt[p.0 as usize]};for(k,i)in set{let(s,t,i)=(&tr[*k as usize],&a[*k as usize],*i as usize);if t[i]==p.0&&(s.1[i]==p.1||s.1[i]==p.0)&&ok(&p.2,&s.0,t,i,&v){if s.1[i]==p.1{net+=1}else{net-=1;bad+=1;if *c as i64-bad<=best.0{break}}}}if *c as i64-bad<=best.0{continue}if net>best.0{best=(net,Some(p.clone()))}}
  let Some(p)=best.1 else{break};if best.0<10{break}for(s,t)in tr.iter().zip(a.iter_mut()){apply(&p,s,t,&v)}for(s,t)in te.iter().zip(b.iter_mut()){apply(&p,s,t,&v)}ps.push(p);
  if e%20==0{let(x,n)=acc(&tr,&a);let(y,k)=acc(&te,&b);eprintln!("{e} net {} train {:.2}% test {:.2}%",best.0,100.-100.*x as f64/n as f64,100.-100.*y as f64/k as f64)}}
 let mut o=String::from("{\"base\":{\"mapping\":{");let mut z:Vec<usize>=(0..v.len()).filter(|i|base[*i]!=NO&&(tot[*i]>=3||base[*i]!=11)&&!v[*i].chars().any(|c|c.is_ascii_digit()||"@/\\_*=+~^|<>{}".contains(c))&&!v[*i].contains("..")&&!v[*i].contains("www")&&v[*i].chars().all(|c|!c.is_control()&&c!='\u{ad}')).collect();z.sort_by(|a,b|v[*a].cmp(&v[*b]));
 for(i,w)in z.iter().enumerate(){if i>0{o.push(',')}o+=&format!("{:?}:\"{}\"",v[*w],T[base[*w] as usize]);}o+="}},\"patches\":[";
 for(i,p)in ps.iter().enumerate(){if i>0{o.push(',')}o+=&format!("{{\"from\":\"{}\",\"to\":\"{}\",\"criteria\":{}}}",T[p.0 as usize],T[p.1 as usize],js(&p.2,&v))}o+="]}";fs::write("tagger.json",o).unwrap();eprintln!("rules {}",ps.len());}
