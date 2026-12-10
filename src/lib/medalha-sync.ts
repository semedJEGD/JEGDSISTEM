import type { PrismaClient, MedalhaEvento } from '@prisma/client';

interface DegrauJson {
  escolaId?: string;
  escolaNome: string;
  escolaSigla: string;
  atletaNome?: string;
  fotoUrl?: string | null;
  marca?: string;
}

interface PodioNoticiaJson {
  selo: string;
  modalidadeNome: string;
  categoria: string;
  sexo?: string;
  prova?: string;
  manchete: string;
  resumo: string;
  ouro: DegrauJson;
  prata?: DegrauJson | null;
  bronze?: DegrauJson | null;
}

const PODIO_PREFIX = 'PODIO_JSON:';

function norm(v?: string | null): string {
  return (v || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function normMod(v?: string | null): string {
  return norm(v).replace(/\s+/g, '_');
}

function parsePodioJson(conteudo?: string | null): PodioNoticiaJson | null {
  if (!conteudo || !conteudo.startsWith(PODIO_PREFIX)) return null;
  try {
    const parsed = JSON.parse(conteudo.slice(PODIO_PREFIX.length));
    if (parsed && parsed.ouro && parsed.manchete) {
      return parsed as PodioNoticiaJson;
    }
    return null;
  } catch {
    return null;
  }
}

function degrauBateMedalha(deg: DegrauJson | null | undefined, med: MedalhaEvento): boolean {
  if (!deg) return false;
  const mesmoAtleta =
    Boolean(med.atletaNome?.trim()) &&
    Boolean(deg.atletaNome?.trim()) &&
    norm(deg.atletaNome) === norm(med.atletaNome);
  const mesmaEscola =
    (Boolean(deg.escolaId) && deg.escolaId === med.escolaId) ||
    norm(deg.escolaNome) === norm(med.escolaNome) ||
    (Boolean(med.escolaSigla) && norm(deg.escolaSigla) === norm(med.escolaSigla));
  return mesmoAtleta || mesmaEscola;
}

function noticiaBateMedalha(podio: PodioNoticiaJson, med: MedalhaEvento): boolean {
  const sameMod =
    normMod(podio.modalidadeNome) === normMod(med.modalidadeNome) ||
    normMod(podio.modalidadeNome) === normMod(med.modalidadeCodigo);
  if (!sameMod) return false;
  if (norm(podio.categoria) !== norm(med.categoria)) return false;
  if (podio.sexo && norm(podio.sexo) !== norm(med.sexo)) return false;

  const pNoticia = norm(podio.prova);
  const pMed = norm(med.prova);
  if (pNoticia && pMed) return pNoticia === pMed;
  if (!pNoticia && !pMed) return true;

  // Caso histórico em que a notícia foi salva sem campo `prova`, confere pelo atleta/escola
  if (!pNoticia && pMed) {
    const tipo = med.tipo.toUpperCase();
    if (tipo === 'OURO') return degrauBateMedalha(podio.ouro, med);
    if (tipo === 'PRATA') return degrauBateMedalha(podio.prata, med);
    if (tipo === 'BRONZE') return degrauBateMedalha(podio.bronze, med);
  }
  return false;
}

async function buscarFotoAtleta(
  prisma: PrismaClient,
  escolaId: string,
  atletaNome?: string | null
): Promise<string | null> {
  const nome = (atletaNome || '').trim();
  if (!escolaId || !nome) return null;
  const candidato = await prisma.atleta.findFirst({
    where: {
      escolaId,
      nomeCompleto: { contains: nome, mode: 'insensitive' },
    },
    select: { fotoUrl: true },
  });
  return candidato?.fotoUrl || null;
}

function montarTextoPodio(dados: {
  modalidadeNome: string;
  categoria: string;
  prova?: string;
  ouro?: DegrauJson | null;
  prata?: DegrauJson | null;
  bronze?: DegrauJson | null;
}): { manchete: string; resumo: string } {
  const provaTxt = dados.prova?.trim() ? ` — ${dados.prova.trim()}` : '';
  const principal = dados.ouro || dados.prata || dados.bronze;

  const fmtNome = (d?: DegrauJson | null) => {
    if (!d) return '';
    const esc = d.escolaSigla || d.escolaNome;
    return d.atletaNome?.trim() ? `${d.atletaNome.trim()} (${esc})` : esc;
  };

  let manchete = `Pódio oficial em ${dados.modalidadeNome} ${dados.categoria}${provaTxt}!`;
  if (dados.ouro) {
    manchete = `${fmtNome(dados.ouro)} conquista o ouro em ${dados.modalidadeNome} ${dados.categoria}${provaTxt}!`;
  } else if (principal) {
    manchete = `Atualização no pódio de ${dados.modalidadeNome} ${dados.categoria}${provaTxt}: ${fmtNome(principal)}!`;
  }

  const partes: string[] = [];
  if (dados.ouro) partes.push(`🥇 1º ${fmtNome(dados.ouro)}`);
  if (dados.prata) partes.push(`🥈 2º ${fmtNome(dados.prata)}`);
  if (dados.bronze) partes.push(`🥉 3º ${fmtNome(dados.bronze)}`);

  const resumo =
    partes.length > 0
      ? `Pódio oficial: ${partes.join(' · ')}.`
      : `Pódio oficial de ${dados.modalidadeNome} ${dados.categoria}${provaTxt}.`;

  return { manchete, resumo };
}

function avisoBatePodio(
  aviso: { titulo: string; mensagem: string; tipo: string },
  mancheteAntiga: string,
  refs: MedalhaEvento[]
): boolean {
  if (aviso.mensagem.trim() === mancheteAntiga.trim()) return true;
  if (aviso.tipo !== 'URGENTE') return false;

  const msgN = norm(aviso.mensagem);
  const titN = norm(aviso.titulo);
  for (const med of refs) {
    const modN = norm(med.modalidadeNome);
    const catN = norm(med.categoria);
    const provaN = norm(med.prova);
    if (!modN || !catN) continue;
    if (!titN.includes(modN) && !msgN.includes(modN)) continue;
    if (!msgN.includes(catN)) continue;
    if (provaN && !msgN.includes(provaN)) continue;

    const atlN = norm(med.atletaNome);
    const escSigN = norm(med.escolaSigla);
    const escNomN = norm(med.escolaNome);
    if (
      (atlN && msgN.includes(atlN)) ||
      (escSigN && msgN.includes(escSigN)) ||
      (escNomN && msgN.includes(escNomN))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Sincroniza automaticamente NoticiaEvento (incluindo as já publicadas com PODIO_JSON)
 * e AvisoTelao (disparos de telão) sempre que qualquer MedalhaEvento é editada ou excluída.
 */
export async function sincronizarNoticiasEAvisosDaMedalha(
  prisma: PrismaClient,
  params: {
    medalhaAntes: MedalhaEvento;
    medalhaDepois: MedalhaEvento | null;
  }
): Promise<void> {
  const { medalhaAntes, medalhaDepois } = params;
  const refs = [medalhaAntes, ...(medalhaDepois ? [medalhaDepois] : [])];
  const municipioId = medalhaDepois?.municipioId ?? medalhaAntes.municipioId ?? null;
  const whereMun = municipioId ? { municipioId } : {};

  const [noticias, medalhasMun, avisos] = await Promise.all([
    prisma.noticiaEvento.findMany({ where: whereMun }),
    prisma.medalhaEvento.findMany({
      where: whereMun,
      orderBy: { createdAt: 'asc' },
    }),
    prisma.avisoTelao.findMany({ where: whereMun }),
  ]);

  const toDegrau = async (
    med: MedalhaEvento,
    anterior?: DegrauJson | null
  ): Promise<DegrauJson> => {
    const mesmoAtleta =
      Boolean(anterior) &&
      anterior?.escolaId === med.escolaId &&
      norm(anterior?.atletaNome) === norm(med.atletaNome);
    const fotoUrl = mesmoAtleta
      ? anterior?.fotoUrl ?? null
      : await buscarFotoAtleta(prisma, med.escolaId, med.atletaNome);

    return {
      escolaId: med.escolaId,
      escolaNome: med.escolaNome,
      escolaSigla: med.escolaSigla || med.escolaNome,
      atletaNome: med.atletaNome?.trim() || undefined,
      fotoUrl,
      marca: mesmoAtleta ? anterior?.marca : undefined,
    };
  };

  let encontrouNoticiaVinculada = false;

  for (const noticia of noticias) {
    const podio = parsePodioJson(noticia.conteudo);
    if (!podio) continue;

    const bate = refs.some((r) => noticiaBateMedalha(podio, r));
    if (!bate) continue;

    encontrouNoticiaVinculada = true;
    const mancheteAntiga = podio.manchete || noticia.titulo;

    const alvoRef = medalhaDepois || medalhaAntes;
    const mesmoGrupoProvaOriginal = (m: MedalhaEvento) => {
      const sameMod =
        normMod(m.modalidadeCodigo) === normMod(medalhaAntes.modalidadeCodigo) ||
        normMod(m.modalidadeNome) === normMod(podio.modalidadeNome);
      if (!sameMod) return false;
      if (norm(m.categoria) !== norm(podio.categoria)) return false;
      if (podio.sexo && norm(m.sexo) !== norm(podio.sexo)) return false;
      const pNot = norm(podio.prova);
      return !pNot || norm(m.prova) === pNot;
    };

    const aindaTemNoGrupoOriginal = medalhasMun.some(mesmoGrupoProvaOriginal);
    const seguirNovoDestino = Boolean(medalhaDepois && !aindaTemNoGrupoOriginal);

    const provaAlvo = (
      seguirNovoDestino ? medalhaDepois?.prova || '' : podio.prova || alvoRef.prova || ''
    ).trim();
    const categoriaAlvo = (
      seguirNovoDestino
        ? medalhaDepois?.categoria || podio.categoria
        : podio.categoria || alvoRef.categoria
    ).toUpperCase();
    const sexoAlvo = (
      seguirNovoDestino ? medalhaDepois?.sexo || podio.sexo || medalhaAntes.sexo : podio.sexo || alvoRef.sexo
    ).toUpperCase();
    const modNomeAlvo =
      (seguirNovoDestino ? medalhaDepois?.modalidadeNome : podio.modalidadeNome) || alvoRef.modalidadeNome;
    const modCodAlvo = alvoRef.modalidadeCodigo;

    const medalhasGrupo = medalhasMun.filter((m) => {
      const sameMod =
        normMod(m.modalidadeCodigo) === normMod(modCodAlvo) ||
        normMod(m.modalidadeNome) === normMod(modNomeAlvo);
      if (!sameMod) return false;
      if (norm(m.categoria) !== norm(categoriaAlvo)) return false;
      if (norm(m.sexo) !== norm(sexoAlvo)) return false;
      return norm(m.prova) === norm(provaAlvo) || (!norm(m.prova) && !norm(provaAlvo));
    });

    const medOuro = medalhasGrupo.find((m) => m.tipo.toUpperCase() === 'OURO');
    const medPrata = medalhasGrupo.find((m) => m.tipo.toUpperCase() === 'PRATA');
    const medBronze = medalhasGrupo.find((m) => m.tipo.toUpperCase() === 'BRONZE');

    if (!medOuro && !medPrata && !medBronze) {
      // Todas as medalhas desse pódio foram removidas -> remove notícia e disparo vinculados
      await prisma.noticiaEvento.delete({ where: { id: noticia.id } });
      for (const av of avisos) {
        if (avisoBatePodio(av, mancheteAntiga, refs)) {
          await prisma.avisoTelao.delete({ where: { id: av.id } });
        }
      }
      continue;
    }

    const ouroDeg: DegrauJson = medOuro
      ? await toDegrau(medOuro, podio.ouro)
      : {
          escolaNome: 'A Definir',
          escolaSigla: 'OURO',
        };
    const prataDeg: DegrauJson | null = medPrata ? await toDegrau(medPrata, podio.prata) : null;
    const bronzeDeg: DegrauJson | null = medBronze ? await toDegrau(medBronze, podio.bronze) : null;

    const { manchete: novaManchete, resumo: novoResumo } = montarTextoPodio({
      modalidadeNome: modNomeAlvo,
      categoria: categoriaAlvo,
      prova: provaAlvo || undefined,
      ouro: medOuro ? ouroDeg : null,
      prata: prataDeg,
      bronze: bronzeDeg,
    });

    const novoPodio: PodioNoticiaJson = {
      selo: podio.selo || 'PÓDIO OFICIAL',
      modalidadeNome: modNomeAlvo,
      categoria: categoriaAlvo,
      sexo: sexoAlvo,
      prova: provaAlvo || undefined,
      manchete: novaManchete,
      resumo: novoResumo,
      ouro: ouroDeg,
      prata: prataDeg,
      bronze: bronzeDeg,
    };

    await prisma.noticiaEvento.update({
      where: { id: noticia.id },
      data: {
        titulo: novaManchete,
        resumo: novoResumo,
        conteudo: `${PODIO_PREFIX}${JSON.stringify(novoPodio)}`,
        modalidadeNome: modNomeAlvo,
        categoria: categoriaAlvo,
        imagemUrl: ouroDeg.fotoUrl || null,
      },
    });

    for (const av of avisos) {
      if (avisoBatePodio(av, mancheteAntiga, refs)) {
        await prisma.avisoTelao.update({
          where: { id: av.id },
          data: {
            titulo: `${novoPodio.selo} ${modNomeAlvo.toUpperCase()}`,
            mensagem: novaManchete,
          },
        });
      }
    }
  }

  // Fallback: caso tenha sido disparado aviso no Telão sem notícia PODIO_JSON vinculada
  if (!encontrouNoticiaVinculada) {
    const alvoRef = medalhaDepois || medalhaAntes;
    const medalhasGrupo = medalhasMun.filter((m) => {
      const sameMod =
        normMod(m.modalidadeCodigo) === normMod(alvoRef.modalidadeCodigo) ||
        normMod(m.modalidadeNome) === normMod(alvoRef.modalidadeNome);
      if (!sameMod) return false;
      if (norm(m.categoria) !== norm(alvoRef.categoria)) return false;
      if (norm(m.sexo) !== norm(alvoRef.sexo)) return false;
      return norm(m.prova) === norm(alvoRef.prova);
    });
    const medOuro = medalhasGrupo.find((m) => m.tipo.toUpperCase() === 'OURO');
    const medPrata = medalhasGrupo.find((m) => m.tipo.toUpperCase() === 'PRATA');
    const medBronze = medalhasGrupo.find((m) => m.tipo.toUpperCase() === 'BRONZE');

    for (const av of avisos) {
      if (!avisoBatePodio(av, '', refs)) continue;
      if (!medOuro && !medPrata && !medBronze) {
        await prisma.avisoTelao.delete({ where: { id: av.id } });
        continue;
      }
      const { manchete } = montarTextoPodio({
        modalidadeNome: alvoRef.modalidadeNome,
        categoria: alvoRef.categoria,
        prova: alvoRef.prova || undefined,
        ouro: medOuro ? await toDegrau(medOuro) : null,
        prata: medPrata ? await toDegrau(medPrata) : null,
        bronze: medBronze ? await toDegrau(medBronze) : null,
      });
      await prisma.avisoTelao.update({
        where: { id: av.id },
        data: {
          mensagem: manchete,
        },
      });
    }
  }
}
