import assert from 'node:assert/strict';
import {
  removerAtletasDeEstruturaJson,
  sanitizarProvasAtletismo,
} from '../src/lib/chaveamento-sync';
import {
  canonizarProvaAtletismo,
  formatarNomeProvaAtletismo,
  gerarBalizamentoAtletismo,
  isProvaEmRaiasAtletismo,
  isProvaSaltoAtletismo,
  type ProvaAtletismoBalizamento,
} from '../src/lib/chaveamento-service';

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

// 4. Normalização e agrupamento de Salto em Distância no balizamento do Atletismo
assert.equal(canonizarProvaAtletismo('Salto em Distância'), 'salto');
assert.equal(canonizarProvaAtletismo(' salto '), 'salto');
assert.equal(isProvaSaltoAtletismo('Salto em Distância'), true);
assert.equal(isProvaSaltoAtletismo('100m'), false);
assert.equal(isProvaEmRaiasAtletismo('salto'), false);
assert.equal(formatarNomeProvaAtletismo('salto'), 'Salto em Distância');

const balizamentoSalto = gerarBalizamentoAtletismo({
  participantes: [
    {
      id: 'atl-1',
      nome: 'JOÃO SALTO',
      sigla: 'ESC1',
      escolaId: 'esc-1',
      escolaNome: 'Escola 1',
      escolaSigla: 'ESC1',
      statusHomologacao: 'VALIDADA',
      alertas: [],
      provas: ['salto', '100m'],
    },
    {
      id: 'atl-2',
      nome: 'MARIA SALTO',
      sigla: 'ESC2',
      escolaId: 'esc-2',
      escolaNome: 'Escola 2',
      escolaSigla: 'ESC2',
      statusHomologacao: 'VALIDADA',
      alertas: [],
      provas: [' Salto em Distância '],
    },
  ],
  seed: 'TEST_SALTO',
  maxRaiasPorSerie: 5,
});
assert.equal(balizamentoSalto.length, 2);
const provaSalto = balizamentoSalto.find((p) => canonizarProvaAtletismo(p.prova) === 'salto');
assert.ok(provaSalto);
assert.equal(provaSalto.provaEmRaias, false);
assert.equal(provaSalto.series.length, 1);
assert.equal(provaSalto.series[0].raias.length, 2);

console.log('✅ chaveamento-sync.test.ts passed!');
