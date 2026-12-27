const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
try{for(const l of fs.readFileSync(path.join(__dirname,'.env'),'utf8').split('\n')){const m=l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2]}}catch{}
const E=process.env,PORT=E.PORT||3000,BASE=(E.BASE_URL||`http://localhost:${PORT}`).replace(/\/$/,'');
const DIR=E.DATA_DIR||path.join(__dirname,'data'),FILE=path.join(DIR,'db.json');
let db={leads:[],clientes:[],projetos:[],mensalidades:[],pagamentos:[],config:{whatsapp:'',email:'',site:300,manutencao:50,pix:true,cartao:true}};
fs.mkdirSync(DIR,{recursive:true});if(fs.existsSync(FILE))db=JSON.parse(fs.readFileSync(FILE));
const save=()=>{fs.writeFileSync(FILE+'.tmp',JSON.stringify(db,null,1));fs.renameSync(FILE+'.tmp',FILE)};
const sessions=new Map,hits=new Map,id=()=>crypto.randomUUID(),txt=(v,n=200)=>String(v??'').trim().slice(0,n);
const same=(a,b)=>crypto.timingSafeEqual(...[a,b].map(x=>crypto.createHash('sha256').update(String(x)).digest()));
function limit(k,max){const n=Date.now(),a=(hits.get(k)||[]).filter(t=>n-t<9e5);a.push(n);hits.set(k,a);return a.length>max}
const logged=q=>{const t=(q.headers.cookie||'').match(/sid=([\w-]+)/);return !!t&&sessions.get(t[1])>Date.now()};
const send=(r,c,o,h={})=>{r.writeHead(c,{'Content-Type':'application/json',...h});r.end(JSON.stringify(o))};
const body=q=>new Promise((ok,no)=>{let s='';q.on('data',d=>{s+=d;if(s.length>2e4){no(Error('grande'));q.destroy()}});q.on('end',()=>{try{ok(JSON.parse(s||'{}'))}catch(e){no(e)}})});
const mp=async(url,opt={})=>{const r=await fetch('https://api.mercadopago.com'+url,{...opt,signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+E.MP_ACCESS_TOKEN,'Content-Type':'application/json'}});if(!r.ok)throw Error('Mercado Pago '+r.status);return r.json()};
const SERV={site:'Criação de site',manutencao:'Manutenção mensal',personalizado:'Orçamento personalizado'};
const COLS={leads:['nome','contato','servico','mensagem','status'],clientes:['nome','contato','negocio','observacao'],projetos:['nome','cliente','status','prazo'],mensalidades:['cliente','valor','vencimento','status']};
function newLead(b,q){const l={id:id(),data:new Date().toISOString(),nome:txt(b.nome,80),contato:txt(b.contato,80),servico:SERV[b.servico],mensagem:txt(b.mensagem,600),status:b.teste&&logged(q)?'teste':'novo'};if(!l.nome||l.contato.length<8||!l.servico)return;db.leads.push(l);return l}
async function webhook(q,r,u){
 const did=u.searchParams.get('data.id'),sig=Object.fromEntries(String(q.headers['x-signature']||'').split(',').map(p=>p.trim().split('=')));
 if(!E.MP_WEBHOOK_SECRET||!did||!sig.v1)return send(r,401,{});
 const man=`id:${did.toLowerCase()};request-id:${q.headers['x-request-id']};ts:${sig.ts};`;
 if(!same(crypto.createHmac('sha256',E.MP_WEBHOOK_SECRET).update(man).digest('hex'),sig.v1))return send(r,401,{});
 if(u.searchParams.get('type')!=='payment'||!/^\d+$/.test(did))return send(r,200,{});
 const p=await mp('/v1/payments/'+did),x=db.pagamentos.find(y=>y.id===p.external_reference);
 if(x&&p.currency_id==='BRL'&&Math.abs(p.transaction_amount-x.valor)<.01&&!(x.status==='approved'&&x.mpId!==did)){Object.assign(x,{status:p.status,mpId:did,meio:p.payment_method_id,atualizado:new Date().toISOString()});save()}
 send(r,200,{})}
async function api(q,r,u){
 const p=u.pathname.slice(5),m=q.method,ip=E.TRUST_PROXY?String(q.headers['x-forwarded-for']||'').split(',').pop().trim():q.socket.remoteAddress;
 if(p==='webhook'&&m==='POST')return webhook(q,r,u);
 if(p==='config'&&m==='GET')return send(r,200,db.config);
 if(m!=='GET'&&!String(q.headers['content-type']).startsWith('application/json'))return send(r,415,{});
 const b=m==='GET'?{}:await body(q);
 if(p==='login'){if(limit('a'+ip,8))return send(r,429,{erro:'Muitas tentativas. Aguarde 15 minutos.'});
  if((E.ADMIN_PASSWORD||'').length<8||!same(b.usuario,E.ADMIN_USER||'admin')||!same(b.senha,E.ADMIN_PASSWORD))return send(r,401,{erro:'Usuário ou senha incorretos.'});
  const t=id();sessions.set(t,Date.now()+288e5);return send(r,200,{},{'Set-Cookie':`sid=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${BASE.startsWith('https')?'; Secure':''}`})}
 if((p==='leads'||p==='checkout')&&m==='POST'){if(limit('p'+ip,20))return send(r,429,{erro:'Muitos envios. Tente mais tarde.'});
  if(p==='checkout'){if(!['site','manutencao'].includes(b.servico)||!['pix','cartao'].includes(b.metodo)||!db.config[b.metodo])return send(r,400,{erro:'Escolha um serviço com preço fixo e uma forma de pagamento ativa.'})}
  const l=newLead(b,q);if(!l)return send(r,400,{erro:'Preencha nome, contato (mínimo 8 caracteres) e serviço.'});save();
  if(p==='leads')return send(r,201,{ok:true});
  if(!E.MP_ACCESS_TOKEN)return send(r,503,{erro:'Pagamento online ainda não configurado. Seu pedido foi registrado e entraremos em contato.'});
  const pg={id:id(),data:l.data,cliente:l.nome,servico:l.servico,valor:db.config[b.servico],status:'iniciado',teste:l.status==='teste'};
  const back=BASE+'/?pagamento=retorno',types=b.metodo==='pix'?['credit_card','debit_card','prepaid_card','ticket','atm']:['bank_transfer','ticket','atm'];
  const pref=await mp('/checkout/preferences',{method:'POST',body:JSON.stringify({items:[{title:'Claupy: '+l.servico,quantity:1,unit_price:pg.valor,currency_id:'BRL'}],external_reference:pg.id,payment_methods:{excluded_payment_types:types.map(id=>({id}))},back_urls:{success:back,failure:back,pending:back},...(BASE.startsWith('https')?{auto_return:'approved'}:{})})});
  db.pagamentos.push(pg);save();return send(r,200,{url:pref.init_point})}
 if(!logged(q))return send(r,401,{erro:'Faça login.'});
 if(p==='logout'){sessions.clear();return send(r,200,{})}
 if(p==='admin'&&m==='GET')return send(r,200,{...db,mp:{token:!!E.MP_ACCESS_TOKEN,webhook:!!E.MP_WEBHOOK_SECRET,url:BASE+'/api/webhook'}});
 if(p==='admin/config'){const c=db.config,site=+b.site,man=+b.manutencao;if(!(site>0&&man>0))return send(r,400,{erro:'Preços devem ser maiores que zero.'});
  Object.assign(c,{site,manutencao:man,whatsapp:txt(b.whatsapp).replace(/\D/g,''),email:txt(b.email),pix:!!b.pix,cartao:!!b.cartao});save();return send(r,200,c)}
 const [,col,key]=p.split('/');if(!Object.hasOwn(COLS,col))return send(r,404,{});
 if(m==='DELETE')db[col]=db[col].filter(x=>x.id!==key);
 else{let x=db[col].find(y=>y.id===b.id);if(!x)db[col].push(x={id:id(),data:new Date().toISOString()});for(const f of COLS[col])if(f in b)x[f]=txt(b[f],600)}
 save();send(r,200,{ok:true})}
const STATIC={'/':'index.html','/admin':'admin.html','/style.css':'style.css'};
http.createServer(async(q,r)=>{try{const u=new URL(q.url,'http://x');r.setHeader('X-Frame-Options','SAMEORIGIN');r.setHeader('X-Content-Type-Options','nosniff');
 if(u.pathname.startsWith('/api/'))return await api(q,r,u);
 const f=STATIC[u.pathname];if(!f)return send(r,404,{erro:'Não encontrado'});
 r.writeHead(200,{'Content-Type':(f.endsWith('css')?'text/css':'text/html')+'; charset=utf-8'});r.end(fs.readFileSync(path.join(__dirname,'public',f)))
}catch(e){console.error(e.message);if(!r.headersSent)send(r,500,{erro:'Não foi possível concluir. Tente novamente.'})}}).listen(PORT,()=>console.log(BASE));
