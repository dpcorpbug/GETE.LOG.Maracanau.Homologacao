
const saude=(key,status)=>window.geteSaude?.report(key,status);
const el=id=>document.getElementById(id);
const fragmentoConta=new URLSearchParams(location.hash.slice(1));
const tipoLinkConta=fragmentoConta.get('type');
const linkConvite=tipoLinkConta==='invite'||tipoLinkConta==='recovery';
const processarLinkConta=linkConvite||tipoLinkConta==='email_change';
// A conexão só é habilitada no caminho oficial de homologação.
const ambienteHomologacao=location.origin==='https://dpcorpbug.github.io' && location.pathname.startsWith('/GETE.LOG.Maracanau.Homologacao/');
const banco=ambienteHomologacao ? window.supabase?.createClient('https://mymfagvfgiburgvjsexa.supabase.co','sb_publishable_J8RhKxqo97l2Di3oGQenQw_FRWMPo0n',{auth:{persistSession:false,detectSessionInUrl:processarLinkConta,storageKey:"getelog-homologacao-auth"}}) : null;
if(!ambienteHomologacao)el("status").textContent="Conexão bloqueada: abra o endereço oficial de homologação.";
const chaveArea=new Map([
 ['geoeduc_base_v1','rede'],['gete_tipos_catalogo_v1','rede'],['gete_educ_poligonos_v1','rede'],
 ['gete_bairros_novos_v1','rede'],['gete_territorio_estilo_v1','rede'],
 ['geoeduc_maracanau_logistica_v1','logistica'],['gete_osrm_url','logistica'],['getelogLogoRecibo','logistica']
]);
let estados=new Map(), acessoAtual=[], fila=Promise.resolve(), pendentes=new Set(), erroGravacao=null;
const painelStatus=el('nuvemStatus');
const informar=(msg)=>{painelStatus.textContent=msg};
function podeGravar(area){
 return (area==='rede' && acessoAtual.includes('unidades.editar')) || (area==='logistica' && acessoAtual.includes('logistica.operar'));
}
async function carregarNuvem(){
 const areas=['rede'];
 if(acessoAtual.includes('logistica.operar')||acessoAtual.includes('logistica.consultar'))areas.push('logistica');
 const {data,error}=await banco.from('gete_estado_html').select('area,revisao,dados').in('area',areas);
 if(error){saude("base","fail");throw error;}
 if(!Array.isArray(data)||data.some(r=>!r||!areas.includes(r.area))||new Set(data.map(r=>r.area)).size!==data.length){saude('base','fail');throw Error('Resposta inesperada da base compartilhada.');}
 const resultado=new Map(data.map(r=>[r.area,r]));
 if(!resultado.has('rede')||((acessoAtual.includes('logistica.operar')||acessoAtual.includes('logistica.consultar'))&&!resultado.has('logistica')))
   {saude('base','fail');throw Error('A base compartilhada não está disponível para esta conta.');}
 // Defesa adicional no cliente; não substitui as políticas RLS.
 if(!acessoAtual.includes('logistica.operar')&&!acessoAtual.includes('logistica.consultar'))resultado.delete('logistica');
 estados=resultado;saude("base","ok");
}
 function conflitoRevisao(erro) {
    return erro?.code === '40001' ||
        (erro?.code === 'P0001' &&
         String(erro?.message || '').includes(
             'Outra conta já salvou nesta área'
         ));
}
function sincronizar(repetir=false){
 // Uma única gravação em andamento por aba; nenhuma repetição automática após erro.
 if(emEnvio)return fila;
if(erroGravacao && (conflitoRevisao(erroGravacao)||!repetir||falhasEnvio>=5||Date.now()<novoEnvioEm)){  informar(conflitoRevisao(erroGravacao)?'Conflito de revisão. Baixe a cópia pendente e busque os dados atualizados.':falhasEnvio>=5?'Limite de tentativas atingido. Baixe uma cópia e busque os dados atualizados.':'Envio pausado. Aguarde antes de tentar novamente.');
  const rejeitada=Promise.reject(erroGravacao);rejeitada.catch(()=>{});return rejeitada;
 }
 if(!pendentes.size)return Promise.resolve();
 clearTimeout(temporizador);
 emEnvio=true;
 fila=(async()=>{
  try{
   // Processa cada área no máximo uma vez neste ciclo.
   for(const area of [...pendentes]){
    const estado=estados.get(area);
    pendentes.delete(area);areaEmEnvio=area;
    informar('Salvando alterações no Supabase…');
    try{
     const revisao=estado.revisao;
     const {data,error}=await banco.rpc('gete_salvar_estado_html',{p_area:area,p_revisao:revisao,p_dados:structuredClone(estado.dados)});
     if(error)throw error;
     if(!Number.isSafeInteger(data)||data!==Number(revisao)+1)throw Object.assign(Error('Revisão retornada não confirmada.'),{code:'40001'});
     estado.revisao=data;erroGravacao=null;falhasEnvio=0;novoEnvioEm=0;
    }catch(e){pendentes.add(area);throw e}
   }
   saude('sync',pendentes.size?'pending':'ok');informar(pendentes.size?'Alterações aguardando envio…':'Alterações confirmadas no Supabase.');
  }catch(e){
   erroGravacao=e;falhasEnvio++;novoEnvioEm=Date.now()+Math.min(60000,2000*2**Math.min(falhasEnvio-1,5));
   saude('sync','fail');informar(conflitoRevisao(e)?'Conflito de revisão. Envio bloqueado. Baixe uma cópia e busque os dados atualizados.':'Salvamento não confirmado. Baixe uma cópia; nova tentativa somente manual após a pausa.');throw e;
  }finally{
   emEnvio=false;areaEmEnvio=null;
   if(!erroGravacao&&pendentes.size)agendarEnvio();
  }
 })();
 fila.catch(()=>{});return fila;
}
let temporizador,emEnvio=false,falhasEnvio=0,novoEnvioEm=0,atualizandoNuvem=false,areaEmEnvio=null;
function agendarEnvio(){
 clearTimeout(temporizador);
 if(!erroGravacao&&!emEnvio)temporizador=setTimeout(()=>sincronizar().catch(()=>{}),1500);
}
function alterar(area,fn){
 const estado=estados.get(area);
 if(!estado||!podeGravar(area))throw Error('Sua conta não pode editar esta área.');
 if(atualizandoNuvem)throw Error('Atualização em andamento. Aguarde a conclusão.');
 if(erroGravacao)throw Error('Envio pausado. Preserve a cópia pendente e resolva a sincronização antes de editar.');
 const antes=JSON.stringify(estado.dados);
 fn(estado.dados);
 if(antes===JSON.stringify(estado.dados))return;
 pendentes.add(area);
 saude('sync','pending');informar('Alterações aguardando envio…');agendarEnvio();
}
function podeConsultarLogistica(){return acessoAtual.includes('logistica.operar')||acessoAtual.includes('logistica.consultar')}
function colecaoLogistica(tabela){
 if(!['recibos','snapshots'].includes(tabela))throw Error('Coleção inválida.');
 if(!podeConsultarLogistica())return [];
 return structuredClone(estados.get('logistica')?.dados[tabela]||[]);
}
function perfilValido(perfil,permissoes){return perfil?.ativo===true && Array.isArray(permissoes) && permissoes.includes('rede.consultar')}
function montarTela(){
 const ocultar=[];
 if(!acessoAtual.includes('logistica.operar'))ocultar.push('#t3','#a3','option[value="t3"]');
 if(!acessoAtual.includes('unidades.editar'))ocultar.push('#t5','#a5','option[value="t5"]','[data-admin-unidade]','#geteNova');
 const regras=(ocultar.length?ocultar.join(',')+'{display:none!important}':'')+' #logAutoBtn,#logAutoOff{display:none!important}';
 el('gete').srcdoc=conteudo.replace('</head>','<style>'+regras+'</style></head>');
}
const temporarios=new Map();
const armazenamento={
 getItem(chave){return chaveArea.has(chave)?estados.get(chaveArea.get(chave))?.dados[chave]??null:temporarios.get(chave)??null},
 setItem(chave,valor){
  const area=chaveArea.get(chave);
  if(area)alterar(area,d=>{d[chave]=String(valor)});
  else temporarios.set(chave,String(valor));
 },
 removeItem(chave){
  const area=chaveArea.get(chave);
  if(area)alterar(area,d=>{delete d[chave]});
  else temporarios.delete(chave);
 }
};
window.geteNuvem={
 temReciboAnexado(id){return podeConsultarLogistica()&&(estados.get("logistica")?.dados.recibos||[]).some(doc=>doc.id===id)},
 podeConsultarLogistica,
 armazenamento:new Proxy(armazenamento,{
  ownKeys(){return [...chaveArea.keys()].filter(k=>armazenamento.getItem(k)!=null)},
  getOwnPropertyDescriptor(){return {enumerable:true,configurable:true}}
 }),
 async recarregar(){
  if(atualizandoNuvem)return;atualizandoNuvem=true;
  try{await sincronizar();if(pendentes.size)throw Error('Ainda há alterações pendentes.');await carregarNuvem();montarTela()}
  catch(e){informar('Não foi possível atualizar. '+e.message)}finally{atualizandoNuvem=false}
 },
 listar(tabela){return colecaoLogistica(tabela)},
 async documentos(tabela,fn){
  if(!podeGravar('logistica'))throw Error('Sua conta não pode editar esta área.');
  if(!['recibos','snapshots'].includes(tabela))throw Error('Coleção inválida.');
  const itens=new Map(this.listar(tabela).map(x=>[x.id,x]));
  const r=fn({put:x=>itens.set(x.id,structuredClone(x)),delete:id=>itens.delete(id),clear:()=>itens.clear()});
  alterar('logistica',d=>{d[tabela]=[...itens.values()]});
  return r;
 },
 async zerarLogistica(log){
  alterar('logistica',d=>{
   d.geoeduc_maracanau_logistica_v1=log;d.recibos=[];d.snapshots=[];
  });
  await sincronizar();
 }
};
el('nuvemAtualizar').onclick=async()=>{
 if(atualizandoNuvem||emEnvio)return;
 if(erroGravacao){
  if(!confirm('Há alterações não confirmadas. Descartar sua edição pendente e carregar os dados atuais? Cancele e use Baixar cópia antes de continuar.'))return;
  clearTimeout(temporizador);atualizandoNuvem=true;
  try{
   await carregarNuvem();pendentes.clear();erroGravacao=null;falhasEnvio=0;novoEnvioEm=0;fila=Promise.resolve();montarTela();
   informar('Dados atuais carregados do Supabase.');
  }catch(e){informar(e.message)}finally{atualizandoNuvem=false}
  return;
 }
 await window.geteNuvem.recarregar();
};
el('nuvemSalvar').onclick=()=>sincronizar(true).catch(()=>{});
el('nuvemBackup').onclick=()=>{
 const entries={};
 for(const chave of chaveArea.keys()){const v=armazenamento.getItem(chave);if(v!==null)entries[chave]=v}
 const dados={format:'GETE_HOMOLOGACAO_FULL_BACKUP',version:2,createdAt:new Date().toISOString(),entries,documentos:window.geteNuvem.listar('recibos'),recuperacaoNuvem:[...new Set([...pendentes,...(areaEmEnvio?[areaEmEnvio]:[])])].map(area=>({area,revisao:estados.get(area)?.revisao,dados:estados.get(area)?.dados}))};
 const url=URL.createObjectURL(new Blob([JSON.stringify(dados)],{type:'application/json'}));
 const link=document.createElement('a');link.href=url;link.download='HOMOLOGACAO_GETELOG_copia_nuvem.json';link.click();saude('backup','ok');
 setTimeout(()=>URL.revokeObjectURL(url),1000);
};
window.addEventListener('beforeunload',e=>{if(pendentes.size||painelStatus.textContent.startsWith('Salvando')){e.preventDefault();e.returnValue=''}});
const form=el('login');
form.onsubmit=async e=>{
 e.preventDefault();
 if(!banco){el('status').textContent='A biblioteca de login não carregou.';return}
 window.geteSaude?.reset();
 const botao=form.querySelector('button'),v=new FormData(form);
 botao.disabled=true;el('status').textContent='Verificando acesso…';
 try{
  const {data,error}=await banco.auth.signInWithPassword({email:v.get('email').trim(),password:v.get('senha')});
  if(error)throw error;
  const acesso=await banco.rpc('gete_meus_acessos');
  if(acesso.error)throw acesso.error;
  if(!acesso.data?.includes('rede.consultar'))throw Error('Sua conta precisa da permissão de consulta à rede para abrir o GETE.LOG.');
  const perfil=await banco.from('gete_perfis').select('papel,ativo').eq('usuario_id',data.user.id).maybeSingle();
  if(perfil.error)throw perfil.error;
  if(!perfilValido(perfil.data,acesso.data))throw Error('Perfil indisponível ou inativo.');
  el('abrirUsuarios').hidden=!(perfil.data?.ativo&&perfil.data.papel==='administrador');
  acessoAtual=acesso.data;
  saude("sessao","ok");
  el('abrirConsultaLog').hidden=!acessoAtual.includes('logistica.consultar')||acessoAtual.includes('logistica.operar');
  await carregarNuvem();
  montarTela();
  informar('Base compartilhada carregada.');
  el('conta').textContent=data.user.email;
  el('entrada').hidden=true;el('area').hidden=false;
  window.geteSaude?.authorize(!el('abrirUsuarios').hidden);
 }catch(err){
  window.geteSaude?.reset();saude("sessao","fail");
  clearTimeout(temporizador);estados.clear();acessoAtual=[];temporarios.clear();pendentes.clear();erroGravacao=null;fila=Promise.resolve();
  el('abrirUsuarios').hidden=true;el('abrirConsultaLog').hidden=true;el('gete').removeAttribute('srcdoc');el('area').hidden=true;el('entrada').hidden=false;el('conta').textContent='';
  try{const {error}=await banco.auth.signOut();if(error)throw error}catch(e){saude('sessao','fail')}
  el('status').textContent='Não foi possível entrar. Confira suas credenciais e permissões ou procure a administração.';
 }
 finally{form.reset();botao.disabled=false}
};
el('sair').onclick=async()=>{
 if(atualizandoNuvem)return;atualizandoNuvem=true;
 try{await sincronizar();if(pendentes.size)throw Error('Ainda há alterações pendentes.')}catch(e){atualizandoNuvem=false;informar('Salve ou baixe uma cópia das alterações pendentes antes de sair. '+e.message);return}
 window.geteSaude?.reset();estados.clear();acessoAtual=[];temporarios.clear();
 el('gete').removeAttribute('srcdoc');el('area').hidden=true;el('entrada').hidden=false;
 el('conta').textContent='';el('status').textContent='Sessão encerrada.';
 form.querySelector('button').disabled=true;
 try{const {error}=await banco.auth.signOut();if(error)throw error}catch(e){saude('sessao','fail');el('status').textContent='A interface foi encerrada, mas a revogação da sessão não foi confirmada. Feche esta aba.'}finally{atualizandoNuvem=false;form.querySelector('button').disabled=false}
};
const conviteForm=el('formConvite'), tipoConta=el('tipoConta');
tipoConta.onchange=()=>{
 const escola=tipoConta.value==='escola';
 el('escolhaUnidade').hidden=!escola;
 el('unidadeConvite').required=escola;
 el('permissoesEquipe').hidden=tipoConta.value!=='logistica';
 el('avisoAdministrador').hidden=tipoConta.value!=='administrador';
};
tipoConta.onchange();
el('abrirUsuarios').onclick=async()=>{
 const dlg=el('gerenciarUsuarios'), status=el('conviteStatus');
 if(!dlg.open)dlg.showModal();
 listarContas();
 status.textContent='Carregando unidades…';
 try{
  const {data,error}=await banco.from('gete_unidades').select('id,nome').eq('ativa',true).order('nome');
  if(error)throw error;
  el('unidadeConvite').replaceChildren(new Option('Selecione',''),...data.map(u=>new Option(u.nome,u.id)));
  status.textContent='';
 }catch(e){status.textContent=e.message}
};
conviteForm.onsubmit=async e=>{
 e.preventDefault();
 const botao=el('enviarConvite'), status=el('conviteStatus'), form=new FormData(conviteForm);
 botao.disabled=true;status.textContent='Enviando convite…';
 try{
  const payload={nome:form.get('nome'),email:form.get('email'),papel:tipoConta.value,
   unidade:tipoConta.value==='escola'?form.get('unidade'):null,
   acessos:tipoConta.value==='logistica'?form.getAll('acesso'):[]};
  if(payload.papel==='administrador'&&!confirm('Enviar convite com acesso de administrador para '+payload.email+'?')){status.textContent='Convite cancelado.';return;}
  const {data,error}=await banco.functions.invoke('gerenciar-usuarios',{body:payload});
  if(error){
   const corpo=await error.context?.json?.().catch(()=>null);
   throw Error(corpo?.erro||error.message);
  }
  status.textContent=data.mensagem;
  conviteForm.reset();tipoConta.onchange();listarContas();
 }catch(e){status.textContent=e.message}finally{botao.disabled=false}
};
const contaGerenciar=el('contaGerenciar'), gestaoStatus=el('gestaoStatus');
const formGerenciar=el('formGerenciar');
const permissoesAtuais=el('permissoesAtuais');
for(const label of el('permissoesEquipe').querySelectorAll('label'))permissoesAtuais.append(label.cloneNode(true));
let contasGerenciadas=[], autorGestao='';
async function chamarGestao(body){
 const {data,error}=await banco.functions.invoke('gerenciar-usuarios',{body});
 if(error){
  const resposta=await error.context?.json?.().catch(()=>null);
  throw Error(resposta?.erro||error.message);
 }
 return data;
}
async function listarContas(selecionada=contaGerenciar.value, mensagem=''){
 contaGerenciar.disabled=true;
 formGerenciar.hidden=true;
 gestaoStatus.textContent='Carregando contas…';
 try{
  const contas=[];
  let proxima=true;
  for(let pagina=1;proxima;pagina++){
   const resultado=await chamarGestao({acao:'listar',pagina});
   if(!Array.isArray(resultado.usuarios))throw Error('Atualize a função gerenciar-usuarios no Supabase.');
   contas.push(...resultado.usuarios);
   autorGestao=resultado.autor;
   proxima=resultado.proxima;
  }
  contasGerenciadas=contas.sort((a,b)=>String(a.nome||a.email).localeCompare(String(b.nome||b.email),'pt-BR'));
  contaGerenciar.replaceChildren(new Option('Selecione uma conta',''),...contasGerenciadas.map(c=>
   new Option([c.nome,c.email,c.ativo?'':'Desativada'].filter(Boolean).join(' · '),c.usuario_id)));
  contaGerenciar.value=contasGerenciadas.some(c=>c.usuario_id===selecionada)?selecionada:'';
  contaGerenciar.onchange();
  gestaoStatus.textContent=mensagem||(contas.length?'':'Nenhuma conta cadastrada.');
 }catch(e){gestaoStatus.textContent=e.message}
 finally{contaGerenciar.disabled=false}
}
contaGerenciar.onchange=()=>{
 const c=contasGerenciadas.find(c=>c.usuario_id===contaGerenciar.value);
 formGerenciar.hidden=!c;
 if(!c)return;
 const propria=c.usuario_id===autorGestao;
 const editar=c.papel==='logistica'&&!propria;
 const papel={logistica:'Equipe interna',escola:'Escola',administrador:'Administrador'}[c.papel]||c.papel;
 el('perfilGerenciar').textContent=[papel,c.ativo?'Ativa':'Desativada',propria?'Sua conta':''].filter(Boolean).join(' · ');
 permissoesAtuais.hidden=!editar;
 el('salvarAcessos').hidden=!editar;
 el('alternarConta').hidden=propria;
 el('alternarConta').textContent=c.ativo?'Desativar conta':'Reativar conta';
 el('excluirConta').hidden=propria||c.ativo||c.papel==='administrador';
 for(const campo of permissoesAtuais.querySelectorAll('input'))campo.checked=c.acessos.includes(campo.value);
};
async function alterarConta(acao){
 const c=contasGerenciadas.find(c=>c.usuario_id===contaGerenciar.value);
 if(!c||c.usuario_id===autorGestao)return;
 if(acao==='desativar'&&!confirm('Desativar o acesso de '+(c.email||c.nome)+'?'))return;
 if(acao==='excluir'&&prompt('A exclusão de '+(c.email||c.nome)+' é definitiva. Digite EXCLUIR para confirmar.')!=='EXCLUIR')return;
 const acessos=new FormData(formGerenciar).getAll('acesso');
 const controles=[contaGerenciar,...formGerenciar.querySelectorAll('button,input')];
 controles.forEach(x=>x.disabled=true);
 gestaoStatus.textContent='Aplicando alteração…';
 try{
  const r=await chamarGestao({acao,usuario:c.usuario_id,acessos});
  await listarContas(c.usuario_id,r.mensagem);
 }catch(e){gestaoStatus.textContent=e.message}
 finally{controles.forEach(x=>x.disabled=false)}
}
formGerenciar.onsubmit=e=>{e.preventDefault();alterarConta('acessos')};
el('alternarConta').onclick=()=>alterarConta(contasGerenciadas.find(c=>c.usuario_id===contaGerenciar.value)?.ativo?'desativar':'reativar');
el('excluirConta').onclick=()=>alterarConta('excluir');

function renderConsultaLog(){
 const lista=el('consultaLogLista'), status=el('consultaLogStatus');
 lista.replaceChildren();
 try{
  const dados=estados.get('logistica')?.dados;
  if(!dados)throw Error('A base de Logística não está disponível para esta conta.');
  const origem=dados.geoeduc_maracanau_logistica_v1;
  const registros=(typeof origem==='string'?JSON.parse(origem):origem)?.[el('consultaLogArea').value]||[];
  status.textContent=registros.length?registros.length+' registro(s)':'Nenhum registro nesta área.';
  for(const registro of registros){
   const item=document.createElement('li');
   const campos=[registro.titulo||registro.nome||registro.material||registro.escola||registro.tipo,
    registro.status,registro.quantidade??registro.saldo,registro.data||registro.previsao];
   item.textContent=campos.filter(v=>typeof v==='number'||typeof v==='string'&&v).join(' · ')||'Registro '+(registro.id??'');
   lista.append(item);
  }
 }catch(e){status.textContent=e.message}
}
el('abrirConsultaLog').onclick=()=>{renderConsultaLog();el('consultaLog').showModal()};
el('consultaLogArea').onchange=renderConsultaLog;
el('atualizarConsultaLog').onclick=async()=>{
 try{await carregarNuvem();renderConsultaLog()}catch(e){el('consultaLogStatus').textContent=e.message}
};
if(linkConvite&&banco){
 el('login').hidden=true;
 el('senhaConvite').hidden=false;
}
el('senhaConvite').onsubmit=async e=>{
 e.preventDefault();
 const status=el('status'),botao=e.target.querySelector('button');
 botao.disabled=true;
 try{
  const sessao=await banco.auth.getSession();
  if(sessao.error||!sessao.data.session)throw Error('Link inválido ou expirado. Solicite um novo link de recuperação ou convite.');
  const senha=new FormData(e.target).get('senha');
  const {error}=await banco.auth.updateUser({password:senha});
  if(error)throw error;
  await banco.auth.signOut();
  history.replaceState(null,'',location.pathname);
  e.target.reset();e.target.hidden=true;el('login').hidden=false;
  status.textContent='Senha definida. Agora entre com seu e-mail e sua nova senha.';
 }catch(e){status.textContent=e.message}finally{botao.disabled=false}
};

const menuConta=el('menuConta');
el('acoesConta').addEventListener('click',e=>{if(e.target.closest('button'))menuConta.open=false});
document.addEventListener('pointerdown',e=>{if(!menuConta.contains(e.target))menuConta.open=false});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menuConta.open){menuConta.open=false;menuConta.querySelector('summary').focus()}});
el('gete').addEventListener('load',()=>el('gete').contentDocument?.addEventListener('pointerdown',()=>{menuConta.open=false}));
const retornoConta='https://dpcorpbug.github.io/GETE.LOG.Maracanau.Homologacao/GETELOG_usuarios.html';
for(const b of document.querySelectorAll('.dialogConta [data-fechar]'))b.onclick=()=>b.closest('dialog').close();
el('esqueciSenha').onclick=()=>{
 const f=el('formRecuperar');
 f.elements.email.value=el('login').elements.email.value;
 el('recuperarStatus').textContent='';
 el('recuperarConta').showModal();
};
el('abrirMinhaConta').onclick=()=>{
 el('emailConta').textContent=el('conta').textContent;
 el('minhaContaStatus').textContent='';
 el('minhaConta').showModal();
};
function acaoConta(id,estado,executar){
 el(id).addEventListener('submit',async e=>{
  e.preventDefault();
  const form=e.currentTarget,btn=form.querySelector('button[type="submit"],button:not([type])'), msg=el(estado);
  const dados=new FormData(form);
  btn.disabled=true;msg.textContent='Processando…';
  try{
   if(!banco)throw Error('O Supabase não carregou. Recarregue a página.');
   msg.textContent=await executar(dados);
   form.reset();
  }catch(err){msg.textContent=err.message||'Não foi possível concluir.'}
  finally{btn.disabled=false}
 });
}
acaoConta('formRecuperar','recuperarStatus',async dados=>{
 const {error}=await banco.auth.resetPasswordForEmail(dados.get('email').trim(),{redirectTo:retornoConta});
 if(error)saude('sessao','warn');
 return 'Se o e-mail estiver cadastrado e a solicitação for aceita, confira sua caixa de entrada e o spam. Caso não receba, tente novamente mais tarde.';
});
acaoConta('formTrocarSenha','minhaContaStatus',async dados=>{
 const {error}=await banco.auth.updateUser({password:dados.get('senha')});
 if(error)throw error;
 return 'Senha atualizada. Use a nova senha no próximo login.';
});
acaoConta('formTrocarEmail','minhaContaStatus',async dados=>{
 const novo=dados.get('email').trim();
 if(novo.toLowerCase()===el('conta').textContent.trim().toLowerCase())throw Error('Informe um endereço diferente do atual.');
 const {error}=await banco.auth.updateUser({email:novo},{emailRedirectTo:retornoConta});
 if(error)throw error;
 return 'Solicitação enviada. Siga as instruções que o Supabase enviar por e-mail antes de usar o novo endereço.';
});
if(tipoLinkConta==='email_change'&&banco){
 el('login').querySelector('button').disabled=true;
 (async()=>{
  const {data,error}=await banco.auth.getSession();
  if(data.session)await banco.auth.signOut({scope:'local'});
  history.replaceState(null,'',location.pathname);
  el('status').textContent=error||!data.session?'Confira a mensagem de confirmação do Supabase e tente entrar com seu e-mail.':'Confirmação recebida. Entre com o e-mail atualizado.';
 })().catch(()=>{el('status').textContent='Volte ao login e confira a confirmação de e-mail.'}).finally(()=>{el('login').querySelector('button').disabled=false});
}
