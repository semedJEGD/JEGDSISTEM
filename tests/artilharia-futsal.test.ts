import {
  consolidarArtilhariaLista,
  agruparArtilhariaFutsalPorCategoria,
} from '../src/lib/eventos-service';
import type { ArtilhariaEventoItem } from '../src/types/eventos';

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`❌ FALHA: ${msg}`);
    process.exit(1);
  }
  console.log(`✅ SUCESSO: ${msg}`);
}

const mockLista: ArtilhariaEventoItem[] = [
  {
    id: '1',
    atletaId: 'atl-1',
    atletaNome: 'JOAO PEDRO',
    escolaId: 'esc-1',
    escolaNome: 'U.E. Anisio Gomes',
    escolaSigla: 'ANISIO',
    modalidadeCodigo: 'futsal',
    modalidadeNome: 'Futsal',
    categoria: 'INFANTIL',
    sexo: 'MASCULINO',
    gols: 2,
  },
  {
    id: '2',
    atletaId: 'atl-1',
    atletaNome: 'JOAO PEDRO',
    escolaId: 'esc-1',
    escolaNome: 'U.E. Anisio Gomes',
    escolaSigla: 'ANISIO',
    modalidadeCodigo: 'futsal',
    modalidadeNome: 'Futsal',
    categoria: 'INFANTIL',
    sexo: 'MASCULINO',
    gols: 3,
  },
  {
    id: '3',
    atletaId: 'atl-2',
    atletaNome: 'MARIA CLARA',
    escolaId: 'esc-2',
    escolaNome: 'U.E. Aldenora',
    escolaSigla: 'ALDENORA',
    modalidadeCodigo: 'futsal',
    modalidadeNome: 'Futsal',
    categoria: 'INFANTIL',
    sexo: 'FEMININO',
    gols: 4,
  },
  {
    id: '4',
    atletaId: 'atl-3',
    atletaNome: 'LUCAS SILVA',
    escolaId: 'esc-1',
    escolaNome: 'U.E. Anisio Gomes',
    escolaSigla: 'ANISIO',
    modalidadeCodigo: 'futebol-campo',
    modalidadeNome: 'Futebol de Campo',
    categoria: 'INFANTIL',
    sexo: 'MASCULINO',
    gols: 6,
  },
];

const consolidada = consolidarArtilhariaLista(mockLista);
assert(consolidada.length === 3, 'Consolida registros duplicados do mesmo atleta em 1 linha');
const joao = consolidada.find((a) => a.atletaId === 'atl-1');
assert(joao?.gols === 5, 'Soma gols duplicados do mesmo atleta (2 + 3 = 5)');

const futsalGrupos = agruparArtilhariaFutsalPorCategoria(mockLista);
assert(futsalGrupos.length === 2, 'Agrupa Futsal separando Infantil Feminino e Infantil Masculino e ignora futebol-campo');
assert(futsalGrupos[0].chave === 'INFANTIL__FEMININO', 'Ordena corretamente Infantil Feminino');
assert(futsalGrupos[1].chave === 'INFANTIL__MASCULINO', 'Ordena corretamente Infantil Masculino');
assert(futsalGrupos[1].ranking[0].gols === 5, 'Ranking consolidado traz João Pedro com 5 gols');

console.log('\n🎉 TODOS OS TESTES DE ARTILHARIA FUTSAL PASSARAM!');
