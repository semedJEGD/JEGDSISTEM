import assert from 'node:assert/strict';
import {
  compararMedalhasOficial,
  construirFilaPodiosCerimonia,
  mesclarFilaCerimoniaComBanco,
  ordenarFilaPodiosCerimonia,
} from '../src/lib/premiacao-cerimonia';
import type { MedalhaEventoItem } from '../src/types/eventos';

const mkMed = (
  id: string,
  modalidadeCodigo: string,
  modalidadeNome: string,
  categoria: MedalhaEventoItem['categoria'],
  sexo: MedalhaEventoItem['sexo'],
  tipo: MedalhaEventoItem['tipo'],
  createdAt: string,
  prova?: string
): MedalhaEventoItem => ({
  id,
  municipioId: 'mun-1',
  escolaId: `esc-${id}`,
  escolaNome: `Escola ${id}`,
  escolaSigla: `E-${id}`,
  modalidadeCodigo,
  modalidadeNome,
  categoria,
  sexo,
  tipo,
  prova: prova ?? null,
  atletaNome: `Atleta ${id}`,
  createdAt,
});

// 1. Medalhas lançadas fora de ordem devem sair ordenadas por Modalidade -> Categoria -> Naipe -> Prova
const medalhasDesordenadas: MedalhaEventoItem[] = [
  mkMed('1', 'futsal', 'Futsal', 'JUNIOR', 'FEMININO', 'OURO', '2026-12-10T09:00:00Z'),
  mkMed('2', 'atletismo', 'Atletismo', 'INFANTIL', 'FEMININO', 'OURO', '2026-12-10T09:05:00Z', 'salto'),
  mkMed('3', 'atletismo', 'Atletismo', 'PRE_MIRIM', 'MASCULINO', 'OURO', '2026-12-10T09:10:00Z', '100m'),
  mkMed('4', 'atletismo', 'Atletismo', 'PRE_MIRIM', 'MASCULINO', 'PRATA', '2026-12-10T09:11:00Z', '100m'),
  mkMed('5', 'atletismo', 'Atletismo', 'PRE_MIRIM', 'MASCULINO', 'BRONZE', '2026-12-10T09:12:00Z', '100m'),
  mkMed('6', 'atletismo', 'Atletismo', 'INFANTIL', 'MASCULINO', 'OURO', '2026-12-10T09:15:00Z', '75m'),
  mkMed('7', 'futsal', 'Futsal', 'MIRIM', 'MASCULINO', 'OURO', '2026-12-10T09:20:00Z'),
  mkMed('8', 'futsal', 'Futsal', 'JUNIOR', 'MASCULINO', 'OURO', '2026-12-10T09:25:00Z'),
  mkMed('9', 'atletismo', 'Atletismo', 'INFANTIL', 'FEMININO', 'OURO', '2026-12-10T09:30:00Z', '100m'),
];

const fila = construirFilaPodiosCerimonia(medalhasDesordenadas);
const resumo = fila.map((p) => `${p.modalidadeNome}|${p.categoria}|${p.sexo}|${p.prova || ''}`);

assert.deepEqual(resumo, [
  'Atletismo|PRE_MIRIM|MASCULINO|100m',
  'Atletismo|INFANTIL|MASCULINO|75m',
  'Atletismo|INFANTIL|FEMININO|100m',
  'Atletismo|INFANTIL|FEMININO|salto',
  'Futsal|MIRIM|MASCULINO|',
  'Futsal|JUNIOR|MASCULINO|',
  'Futsal|JUNIOR|FEMININO|',
]);
assert.equal(fila[0].ouro.atletaNome, 'Atleta 3');
assert.equal(fila[0].prata?.atletaNome, 'Atleta 4');
assert.equal(fila[0].bronze?.atletaNome, 'Atleta 5');

// 2. Mesclar fila legada sem ordemManual deve reorganizar preservando incluido = false
const filaLegada = [...fila].reverse().map((p, i) => (i === 0 ? { ...p, incluido: false } : p));
const mescladaAuto = mesclarFilaCerimoniaComBanco(filaLegada, fila, false);
assert.equal(mescladaAuto[0].modalidadeNome, 'Atletismo');
assert.equal(mescladaAuto[0].categoria, 'PRE_MIRIM');
assert.equal(mescladaAuto[mescladaAuto.length - 1].incluido, false);

// 3. Preservar ordem manual quando explicitamente solicitada, e ordenar quando solicitado
const mescladaManual = mesclarFilaCerimoniaComBanco(filaLegada, fila, true);
assert.equal(mescladaManual[0].modalidadeNome, 'Futsal');
const reordenada = ordenarFilaPodiosCerimonia(mescladaManual);
assert.equal(reordenada[0].modalidadeNome, 'Atletismo');

// 4. Lista nominal de medalhas: Modalidade -> Categoria -> Naipe -> Prova -> Ouro -> Prata -> Bronze
const medOrdenadas = [...medalhasDesordenadas].sort(compararMedalhasOficial);
assert.deepEqual(
  medOrdenadas.slice(0, 3).map((m) => m.tipo),
  ['OURO', 'PRATA', 'BRONZE']
);
assert.equal(medOrdenadas[medOrdenadas.length - 1].sexo, 'FEMININO');

console.log('✅ premiacao-cerimonia.test.ts passed!');
