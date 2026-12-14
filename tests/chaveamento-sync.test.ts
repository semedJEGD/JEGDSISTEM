import assert from 'node:assert/strict';
import {
  removerAtletasDeEstruturaJson,
  sanitizarProvasAtletismo,
} from '../src/lib/chaveamento-sync';
import type { ProvaAtletismoBalizamento } from '../src/lib/chaveamento-service';

const provasExemplo: ProvaAtletismoBalizamento[] = [
  {
    prova: '75m',
    provaEmRaias: true,
    maxRaias: 5,
    series: [
      {
        numero: 1,
        nome: 'Bateria 1',
        fase: 'Eliminatórias',
        vagasDiretas: 3,
        raias: [
          {
            raia: 1,
            atletaId: 'atl-emanuelly',
            atletaNome: 'EMANUELLY RODRIGUES TEIXEIRA DE ANDRADE',
            escolaId: 'esc-cietec',
            escolaNome: 'C.I.E.T.E.C',
            escolaSigla: 'C.I.E.T.E.C',
            marca: '',
            posicao: null,
            classificado: false,
            tipoClassificacao: null,
          },
          {
            raia: 2,
            atletaId: 'atl-valentina',
            atletaNome: 'VALENTINA MESQUITA MARINHO',
            escolaId: 'esc-cietec',
            escolaNome: 'C.I.E.T.E.C',
            escolaSigla: 'C.I.E.T.E.C',
            marca: '',
            posicao: null,
            classificado: false,
            tipoClassificacao: null,
          },
        ],
      },
    ],
    fases: [
      {
        numero: 1,
        nome: 'Eliminatórias',
        tipo: 'ELIMINATORIA',
        maxRaias: 5,
        vagasPorTempo: 0,
        series: [
          {
            numero: 1,
            nome: 'Bateria 1',
            fase: 'Eliminatórias',
            vagasDiretas: 3,
            raias: [
              {
                raia: 1,
                atletaId: 'atl-emanuelly',
                atletaNome: 'EMANUELLY RODRIGUES TEIXEIRA DE ANDRADE',
                escolaId: 'esc-cietec',
                escolaNome: 'C.I.E.T.E.C',
                escolaSigla: 'C.I.E.T.E.C',
                marca: '',
                posicao: null,
                classificado: false,
                tipoClassificacao: null,
              },
              {
                raia: 2,
                atletaId: 'atl-valentina',
                atletaNome: 'VALENTINA MESQUITA MARINHO',
                escolaId: 'esc-cietec',
                escolaNome: 'C.I.E.T.E.C',
                escolaSigla: 'C.I.E.T.E.C',
                marca: '',
                posicao: null,
                classificado: false,
                tipoClassificacao: null,
              },
            ],
          },
        ],
      },
    ],
    finalizada: true,
    podio: {
      ouro: {
        raia: 1,
        atletaId: 'atl-emanuelly',
        atletaNome: 'EMANUELLY RODRIGUES TEIXEIRA DE ANDRADE',
        escolaId: 'esc-cietec',
        escolaNome: 'C.I.E.T.E.C',
        escolaSigla: 'C.I.E.T.E.C',
        marca: '',
        posicao: 1,
      },
      prata: null,
      bronze: null,
    },
  },
];

// 1. Deve remover atleta excluída de series, fases e podio, e renumerar raia restante + vagasDiretas
const res = sanitizarProvasAtletismo(provasExemplo, (id) => id !== 'atl-emanuelly');
assert.equal(res.changed, true);
assert.equal(res.provas.length, 1);
assert.equal(res.provas[0].series[0].raias.length, 1);
assert.equal(res.provas[0].series[0].raias[0].atletaId, 'atl-valentina');
assert.equal(res.provas[0].series[0].raias[0].raia, 1);
assert.equal(res.provas[0].series[0].vagasDiretas, 1);
assert.equal(res.provas[0].fases?.[0].series[0].raias.length, 1);
assert.equal(res.provas[0].podio, null);
assert.equal(res.provas[0].finalizada, false);

// 2. Deve remover via removerAtletasDeEstruturaJson sem deixar resquício no JSON
const jsonRes = removerAtletasDeEstruturaJson(
  'BALIZAMENTO_ATLETISMO',
  JSON.stringify({ provas: provasExemplo }),
  new Set(['atl-emanuelly'])
);
assert.equal(jsonRes.changed, true);
assert.equal(jsonRes.estruturaJson?.includes('atl-emanuelly'), false);
assert.equal(jsonRes.estruturaJson?.includes('atl-valentina'), true);

// 3. Se todos os atletas da prova forem removidos, a prova é removida
const vazioRes = sanitizarProvasAtletismo(provasExemplo, () => false);
assert.equal(vazioRes.changed, true);
assert.equal(vazioRes.provas.length, 0);

console.log('✅ chaveamento-sync.test.ts passed!');
