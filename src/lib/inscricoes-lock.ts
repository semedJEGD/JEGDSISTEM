/**
 * Controle centralizado de bloqueio de novas inscrições e edições
 * pelo acesso de Escolas e Professores.
 *
 * Quando ativo, apenas a Coordenação SEMED / SuperAdmin pode criar,
 * editar ou excluir atletas e inscrições; escolas e professores mantêm
 * acesso em modo somente consulta e impressão (crachás, súmulas, fichas e relatórios).
 */
export const INSCRICOES_ESCOLAS_BLOQUEADAS =
  process.env.NEXT_PUBLIC_BLOQUEAR_INSCRICOES_ESCOLAS !== 'false';

export const MENSAGEM_BLOQUEIO_INSCRICOES =
  'Inscrições encerradas pela Coordenação SEMED. Novas inscrições, edições e exclusões pelo acesso de escolas e professores estão bloqueadas (modo somente consulta e impressão).';

export function isOperadorAdminRequest(request: Request): boolean {
  try {
    return request.headers.get('x-jegd-operador') === 'ADMIN';
  } catch {
    return false;
  }
}
