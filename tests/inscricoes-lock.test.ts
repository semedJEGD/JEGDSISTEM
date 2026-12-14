import { INSCRICOES_ESCOLAS_BLOQUEADAS, isOperadorAdminRequest } from '../src/lib/inscricoes-lock';
import { POST as postAtleta, DELETE as deleteAtleta } from '../src/app/api/atletas/route';
import { POST as postInscricao, DELETE as deleteInscricao } from '../src/app/api/inscricoes/route';
import { POST as postUsuario } from '../src/app/api/usuarios/route';

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`❌ FALHA: ${msg}`);
    process.exit(1);
  }
  console.log(`✅ SUCESSO: ${msg}`);
}

async function run() {
  console.log('\n--- TESTE DE BLOQUEIO DE INSCRIÇÕES E EDIÇÕES PARA ESCOLAS/PROFESSORES ---');

  assert(INSCRICOES_ESCOLAS_BLOQUEADAS === true, 'Bloqueio global para escolas/professores deve estar ativo por padrão');

  const escolaReq = new Request('http://localhost/api/atletas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nomeCompleto: 'TESTE BLOQUEIO', escolaId: 'esc-1' }),
  });
  assert(isOperadorAdminRequest(escolaReq) === false, 'Requisição sem header admin não é reconhecida como Coordenação');

  const adminReq = new Request('http://localhost/api/atletas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-jegd-operador': 'ADMIN' },
    body: JSON.stringify({}),
  });
  assert(isOperadorAdminRequest(adminReq) === true, 'Requisição da Coordenação com header x-jegd-operador=ADMIN é reconhecida');

  const resAtletaPost = await postAtleta(escolaReq);
  assert(resAtletaPost.status === 403, 'POST /api/atletas sem header admin retorna HTTP 403');

  const resAtletaDel = await deleteAtleta(new Request('http://localhost/api/atletas?id=atl-1', { method: 'DELETE' }));
  assert(resAtletaDel.status === 403, 'DELETE /api/atletas sem header admin retorna HTTP 403');

  const resInscPost = await postInscricao(
    new Request('http://localhost/api/inscricoes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ escolaId: 'esc-1' }),
    })
  );
  assert(resInscPost.status === 403, 'POST /api/inscricoes sem header admin retorna HTTP 403');

  const resInscDel = await deleteInscricao(new Request('http://localhost/api/inscricoes?id=insc-1', { method: 'DELETE' }));
  assert(resInscDel.status === 403, 'DELETE /api/inscricoes sem header admin retorna HTTP 403');

  const resUsuarioPost = await postUsuario(
    new Request('http://localhost/api/usuarios', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'Prof Teste' }),
    })
  );
  assert(resUsuarioPost.status === 403, 'POST /api/usuarios sem header admin retorna HTTP 403');

  // Com header admin, passa da barreira 403 e chega na validação de payload (HTTP 400)
  const resAdminPayloadIncompleto = await postAtleta(adminReq);
  assert(resAdminPayloadIncompleto.status === 400, 'POST /api/atletas com header admin passa pelo bloqueio e valida payload (HTTP 400)');

  console.log('\n🎉 TODOS OS TESTES DE BLOQUEIO DE INSCRIÇÕES PASSARAM!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
