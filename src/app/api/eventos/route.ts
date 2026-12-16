import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sincronizarNoticiasEAvisosDaMedalha } from '@/lib/medalha-sync';
import { sanitizarProvasAtletismo } from '@/lib/chaveamento-sync';
import type { ProvaAtletismoBalizamento } from '@/lib/chaveamento-service';

export const dynamic = 'force-dynamic';
export const preferredRegion = ['gru1'];

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const municipioId = searchParams.get('municipioId');
    const incluirAtletas = searchParams.get('incluirAtletas') !== '0';
    const incluirAuditoria = searchParams.get('incluirAuditoria') === '1';
    const noCache = searchParams.get('nocache') === '1';
    const where = municipioId && municipioId !== 'ALL' ? { municipioId } : {};

    const [noticias, cronograma, partidas, artilharia, medalhas, avisos, chaveamentos, inscricoes] = await Promise.all([
      prisma.noticiaEvento.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.cronogramaItem.findMany({
        where,
        orderBy: [{ dataEvento: 'asc' }, { horarioInicio: 'asc' }, { ordem: 'asc' }],
      }),
      prisma.partidaEvento.findMany({
        where,
        orderBy: [{ dataEvento: 'asc' }, { horario: 'asc' }, { numeroJogo: 'asc' }],
      }),
      prisma.artilhariaEvento.findMany({
        where,
        orderBy: [{ gols: 'desc' }, { atletaNome: 'asc' }],
      }),
      prisma.medalhaEvento.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.avisoTelao.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.chaveamentoEvento.findMany({
        where,
        select: {
          id: true,
          municipioId: true,
          modalidadeCodigo: true,
          modalidadeNome: true,
          categoria: true,
          sexo: true,
          prova: true,
          formato: true,
          seed: true,
          status: true,
          criadoPor: true,
          congeladoEm: true,
          auditoriaJson: incluirAuditoria,
          estruturaJson: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      incluirAtletas
        ? prisma.inscricao.findMany({
            where,
            select: {
              atletaId: true,
              categoria: true,
              sexo: true,
              prova: true,
              atleta: {
                select: {
                  id: true,
                  nomeCompleto: true,
                  fotoUrl: true,
                  categoria: true,
                  sexo: true,
                },
              },
              escola: {
                select: {
                  id: true,
                  nome: true,
                  sigla: true,
                },
              },
              modalidade: {
                select: {
                  codigo: true,
                  nome: true,
                },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    // Monta quadro público de atletas participantes (LGPD-safe: sem CPF/RG/telefone)
    const atletasMap = new Map<
      string,
      {
        id: string;
        nomeCompleto: string;
        fotoUrl?: string | null;
        escolaId: string;
        escolaNome: string;
        escolaSigla: string;
        categoria: string;
        sexo: string;
        modsMap: Map<string, { codigo: string; nome: string; provas: Set<string> }>;
      }
    >();

    for (const i of inscricoes) {
      if (!i.atleta || !i.escola || !i.modalidade) continue;
      if (!atletasMap.has(i.atleta.id)) {
        atletasMap.set(i.atleta.id, {
          id: i.atleta.id,
          nomeCompleto: i.atleta.nomeCompleto,
          fotoUrl: i.atleta.fotoUrl,
          escolaId: i.escola.id,
          escolaNome: i.escola.nome,
          escolaSigla: i.escola.sigla || i.escola.nome,
          categoria: i.categoria || i.atleta.categoria,
          sexo: i.sexo || i.atleta.sexo,
          modsMap: new Map(),
        });
      }
      const entry = atletasMap.get(i.atleta.id)!;
      const cod = i.modalidade.codigo;
      if (!entry.modsMap.has(cod)) {
        entry.modsMap.set(cod, { codigo: cod, nome: i.modalidade.nome, provas: new Set() });
      }
      if (i.prova) {
        i.prova
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean)
          .forEach((p) => entry.modsMap.get(cod)!.provas.add(p));
      }
    }

    const atletasParticipantes = Array.from(atletasMap.values())
      .map((a) => ({
        id: a.id,
        nomeCompleto: a.nomeCompleto,
        fotoUrl: a.fotoUrl,
        escolaId: a.escolaId,
        escolaNome: a.escolaNome,
        escolaSigla: a.escolaSigla,
        categoria: a.categoria,
        sexo: a.sexo,
        modalidades: Array.from(a.modsMap.values()).map((m) => ({
          codigo: m.codigo,
          nome: m.nome,
          provas: Array.from(m.provas),
        })),
      }))
      .sort((a, b) => a.nomeCompleto.localeCompare(b.nomeCompleto, 'pt-BR'));

    let chaveamentosSanitizados = chaveamentos;
    const temBalizamentoAtletismo = chaveamentos.some(
      (c) => c.formato === 'BALIZAMENTO_ATLETISMO' && Boolean(c.estruturaJson)
    );
    if (temBalizamentoAtletismo) {
      const [atletasAtivos, inscricoesAtletismo] = await Promise.all([
        prisma.atleta.findMany({
          where,
          select: {
            id: true,
            nomeCompleto: true,
            categoria: true,
            sexo: true,
            escolaId: true,
            escola: { select: { nome: true, sigla: true } },
          },
        }),
        prisma.inscricao.findMany({
          where: {
            ...where,
            modalidade: { codigo: 'atletismo' },
          },
          select: { atletaId: true },
        }),
      ]);
      const atletaAtivoMap = new Map(atletasAtivos.map((a) => [a.id, a]));
      const atletismoInscritosSet = new Set(inscricoesAtletismo.map((i) => i.atletaId));

      chaveamentosSanitizados = chaveamentos.map((ch) => {
        if (ch.formato !== 'BALIZAMENTO_ATLETISMO' || !ch.estruturaJson) return ch;
        try {
          const est = JSON.parse(ch.estruturaJson);
          if (!Array.isArray(est?.provas)) return ch;
          const provasEditadasMap = new Map(
            (est.provas as ProvaAtletismoBalizamento[]).map((p) => [p.prova, Boolean(p.editadaManualmente)])
          );
          const res = sanitizarProvasAtletismo(
            est.provas as ProvaAtletismoBalizamento[],
            (atletaId, provaNome) => {
              const atl = atletaAtivoMap.get(atletaId);
              if (!atl) return false;
              if (atl.categoria !== ch.categoria || atl.sexo !== ch.sexo) return false;
              return Boolean(provasEditadasMap.get(provaNome)) || atletismoInscritosSet.has(atletaId);
            },
            (atletaId) => {
              const atl = atletaAtivoMap.get(atletaId);
              if (!atl) return undefined;
              return {
                atletaNome: atl.nomeCompleto,
                escolaId: atl.escolaId,
                escolaNome: atl.escola?.nome || '',
                escolaSigla: atl.escola?.sigla || atl.escola?.nome || '',
              };
            }
          );
          if (!res.changed) return ch;
          return {
            ...ch,
            estruturaJson: JSON.stringify({ ...est, provas: res.provas }),
          };
        } catch {
          return ch;
        }
      });
    }

    const headers: HeadersInit = noCache
      ? { 'Cache-Control': 'no-store' }
      : {
          'Cache-Control': 'public, s-maxage=45, stale-while-revalidate=120',
          'Vercel-CDN-Cache-Control': 'public, s-maxage=45, stale-while-revalidate=120',
        };

    return NextResponse.json(
      {
        success: true,
        data: {
          noticias,
          cronograma,
          partidas,
          artilharia,
          medalhas,
          avisos,
          chaveamentos: chaveamentosSanitizados,
          atletasParticipantes,
          updatedAt: new Date().toISOString(),
        },
      },
      { headers }
    );
  } catch (error: any) {
    console.error('[API /api/eventos GET]', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Erro ao carregar eventos' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { entidade, dados } = body || {};

    if (!entidade || !dados) {
      return NextResponse.json({ success: false, error: 'Payload inválido' }, { status: 400 });
    }

    let result: any;

    switch (entidade) {
      case 'noticia':
        result = await prisma.noticiaEvento.create({
          data: {
            municipioId: dados.municipioId || null,
            titulo: dados.titulo,
            resumo: dados.resumo,
            conteudo: dados.conteudo || null,
            modalidadeNome: dados.modalidadeNome || null,
            categoria: dados.categoria || null,
            horarioOcorrencia: dados.horarioOcorrencia || null,
            local: dados.local || null,
            imagemUrl: dados.imagemUrl || null,
            destaqueTelao: dados.destaqueTelao ?? true,
            publicado: dados.publicado ?? true,
            autor: dados.autor || 'Coordenação SEMED',
          },
        });
        break;

      case 'cronograma':
        result = await prisma.cronogramaItem.create({
          data: {
            municipioId: dados.municipioId || null,
            titulo: dados.titulo,
            descricao: dados.descricao || null,
            etapa: dados.etapa || '1ª Etapa',
            modalidadeNome: dados.modalidadeNome || null,
            categoria: dados.categoria || null,
            local: dados.local || null,
            dataEvento: dados.dataEvento,
            horarioInicio: dados.horarioInicio,
            horarioFim: dados.horarioFim || null,
            status: dados.status || 'PREVISTO',
            resumoResultado: dados.resumoResultado || null,
            ordem: Number(dados.ordem || 0),
          },
        });
        break;

      case 'cronograma_lote':
        result = await prisma.cronogramaItem.createMany({
          data: (dados.itens || []).map((item: any, idx: number) => ({
            municipioId: dados.municipioId || null,
            titulo: item.titulo,
            descricao: item.descricao || null,
            etapa: item.etapa || '1ª Etapa',
            modalidadeNome: item.modalidadeNome || null,
            categoria: item.categoria || null,
            local: item.local || null,
            dataEvento: item.dataEvento,
            horarioInicio: item.horarioInicio,
            horarioFim: item.horarioFim || null,
            status: item.status || 'PREVISTO',
            resumoResultado: item.resumoResultado || null,
            ordem: Number(item.ordem ?? idx + 1),
          })),
        });
        break;

      case 'partida':
        result = await prisma.partidaEvento.create({
          data: {
            municipioId: dados.municipioId || null,
            numeroJogo: dados.numeroJogo ? Number(dados.numeroJogo) : null,
            modalidadeCodigo: dados.modalidadeCodigo,
            modalidadeNome: dados.modalidadeNome,
            categoria: dados.categoria,
            sexo: dados.sexo,
            fase: dados.fase || 'GRUPOS',
            grupo: dados.grupo || null,
            dataEvento: dados.dataEvento,
            horario: dados.horario,
            local: dados.local || null,
            escolaAId: dados.escolaAId,
            escolaANome: dados.escolaANome,
            escolaASigla: dados.escolaASigla || null,
            escolaBId: dados.escolaBId,
            escolaBNome: dados.escolaBNome,
            escolaBSigla: dados.escolaBSigla || null,
            placarA: Number(dados.placarA || 0),
            placarB: Number(dados.placarB || 0),
            detalhesPlacar: dados.detalhesPlacar || null,
            status: dados.status || 'AGENDADO',
            observacao: dados.observacao || null,
          },
        });
        break;

      case 'partidas_lote':
        result = await prisma.partidaEvento.createMany({
          data: (dados.partidas || []).map((p: any) => ({
            municipioId: dados.municipioId || null,
            numeroJogo: p.numeroJogo ? Number(p.numeroJogo) : null,
            modalidadeCodigo: p.modalidadeCodigo,
            modalidadeNome: p.modalidadeNome,
            categoria: p.categoria,
            sexo: p.sexo,
            fase: p.fase || 'GRUPOS',
            grupo: p.grupo || null,
            dataEvento: p.dataEvento,
            horario: p.horario,
            local: p.local || null,
            escolaAId: p.escolaAId,
            escolaANome: p.escolaANome,
            escolaASigla: p.escolaASigla || null,
            escolaBId: p.escolaBId,
            escolaBNome: p.escolaBNome,
            escolaBSigla: p.escolaBSigla || null,
            placarA: 0,
            placarB: 0,
            status: 'AGENDADO',
          })),
        });
        break;

      case 'artilharia': {
        const modCod = String(dados.modalidadeCodigo || 'futsal').toLowerCase().replace(/-/g, '_');
        const atletaNome = String(dados.atletaNome || '').trim();
        const categoria = String(dados.categoria || 'INFANTIL');
        const sexo = String(dados.sexo || 'MASCULINO');
        const golsDelta = Math.max(0, Number(dados.gols ?? 1));
        const modo = dados.modo === 'DEFINIR' ? 'DEFINIR' : 'SOMA';
        const munId = dados.municipioId || null;

        const existente = await prisma.artilhariaEvento.findFirst({
          where: {
            municipioId: munId,
            modalidadeCodigo: modCod,
            categoria,
            sexo,
            ...(dados.atletaId
              ? {
                  OR: [
                    { atletaId: dados.atletaId },
                    {
                      escolaId: dados.escolaId,
                      atletaNome: { equals: atletaNome, mode: 'insensitive' },
                    },
                  ],
                }
              : {
                  escolaId: dados.escolaId,
                  atletaNome: { equals: atletaNome, mode: 'insensitive' },
                }),
          },
        });

        if (existente) {
          result = await prisma.artilhariaEvento.update({
            where: { id: existente.id },
            data: {
              gols: modo === 'DEFINIR' ? golsDelta : existente.gols + golsDelta,
              atletaId: dados.atletaId || existente.atletaId || null,
              fotoUrl: dados.fotoUrl || existente.fotoUrl || null,
              escolaSigla: dados.escolaSigla || existente.escolaSigla || null,
            },
          });
        } else {
          result = await prisma.artilhariaEvento.create({
            data: {
              municipioId: munId,
              atletaId: dados.atletaId || null,
              atletaNome,
              fotoUrl: dados.fotoUrl || null,
              escolaId: dados.escolaId,
              escolaNome: dados.escolaNome,
              escolaSigla: dados.escolaSigla || null,
              modalidadeCodigo: modCod,
              modalidadeNome: dados.modalidadeNome || 'Futsal',
              categoria,
              sexo,
              gols: golsDelta,
            },
          });
        }
        break;
      }

      case 'artilharia_lote': {
        const itensRaw: any[] = Array.isArray(dados.itens) ? dados.itens : [];
        const munId = dados.municipioId || null;
        const resultados = [];
        for (const item of itensRaw) {
          const golsDelta = Math.max(0, Number(item.gols ?? 0));
          if (golsDelta <= 0 && item.modo !== 'DEFINIR') continue;
          const modCod = String(item.modalidadeCodigo || 'futsal').toLowerCase().replace(/-/g, '_');
          const atletaNome = String(item.atletaNome || '').trim();
          const categoria = String(item.categoria || 'INFANTIL');
          const sexo = String(item.sexo || 'MASCULINO');
          if (!item.escolaId || !atletaNome) continue;

          const existente = await prisma.artilhariaEvento.findFirst({
            where: {
              municipioId: item.municipioId ?? munId,
              modalidadeCodigo: modCod,
              categoria,
              sexo,
              ...(item.atletaId
                ? {
                    OR: [
                      { atletaId: item.atletaId },
                      {
                        escolaId: item.escolaId,
                        atletaNome: { equals: atletaNome, mode: 'insensitive' },
                      },
                    ],
                  }
                : {
                    escolaId: item.escolaId,
                    atletaNome: { equals: atletaNome, mode: 'insensitive' },
                  }),
            },
          });

          if (existente) {
            const updated = await prisma.artilhariaEvento.update({
              where: { id: existente.id },
              data: {
                gols: item.modo === 'DEFINIR' ? golsDelta : existente.gols + golsDelta,
                atletaId: item.atletaId || existente.atletaId || null,
                fotoUrl: item.fotoUrl || existente.fotoUrl || null,
                escolaSigla: item.escolaSigla || existente.escolaSigla || null,
              },
            });
            resultados.push(updated);
          } else if (golsDelta > 0) {
            const created = await prisma.artilhariaEvento.create({
              data: {
                municipioId: item.municipioId ?? munId,
                atletaId: item.atletaId || null,
                atletaNome,
                fotoUrl: item.fotoUrl || null,
                escolaId: item.escolaId,
                escolaNome: item.escolaNome,
                escolaSigla: item.escolaSigla || null,
                modalidadeCodigo: modCod,
                modalidadeNome: item.modalidadeNome || 'Futsal',
                categoria,
                sexo,
                gols: golsDelta,
              },
            });
            resultados.push(created);
          }
        }
        result = resultados;
        break;
      }

      case 'medalha':
        result = await prisma.medalhaEvento.create({
          data: {
            municipioId: dados.municipioId || null,
            escolaId: dados.escolaId,
            escolaNome: dados.escolaNome,
            escolaSigla: dados.escolaSigla || null,
            modalidadeCodigo: dados.modalidadeCodigo,
            modalidadeNome: dados.modalidadeNome,
            categoria: dados.categoria || 'INFANTIL',
            sexo: dados.sexo || 'MASCULINO',
            prova: dados.prova || null,
            tipo: dados.tipo,
            atletaNome: dados.atletaNome || null,
          },
        });
        break;

      case 'aviso':
        result = await prisma.avisoTelao.create({
          data: {
            municipioId: dados.municipioId || null,
            titulo: dados.titulo,
            mensagem: dados.mensagem,
            tipo: dados.tipo || 'CHAMADA',
            ativo: dados.ativo ?? true,
          },
        });
        break;

      case 'chaveamento': {
        if (dados.substituirExistenteId) {
          const antigo = await prisma.chaveamentoEvento.findUnique({
            where: { id: dados.substituirExistenteId },
          });
          if (antigo) {
            const codNorm = antigo.modalidadeCodigo;
            const variantes = Array.from(
              new Set([codNorm, codNorm.replace(/_/g, '-'), codNorm.replace(/-/g, '_')])
            );
            await prisma.partidaEvento.deleteMany({
              where: {
                municipioId: antigo.municipioId,
                modalidadeCodigo: { in: variantes },
                categoria: antigo.categoria,
                sexo: antigo.sexo,
              },
            });
            await prisma.chaveamentoEvento.delete({ where: { id: antigo.id } });
          }
        }

        const chaveamento = await prisma.chaveamentoEvento.create({
          data: {
            municipioId: dados.municipioId || null,
            modalidadeCodigo: dados.modalidadeCodigo,
            modalidadeNome: dados.modalidadeNome,
            categoria: dados.categoria,
            sexo: dados.sexo,
            prova: dados.prova || null,
            formato: dados.formato,
            seed: dados.seed,
            status: dados.status || 'RASCUNHO',
            criadoPor: dados.criadoPor || 'Coordenação SEMED',
            congeladoEm: dados.status === 'CONGELADO' ? new Date() : null,
            auditoriaJson: dados.auditoriaJson || null,
            estruturaJson: dados.estruturaJson || null,
          },
        });

        let partidasCriadas = 0;
        if (Array.isArray(dados.partidas) && dados.partidas.length > 0) {
          const batch = await prisma.partidaEvento.createMany({
            data: dados.partidas.map((p: any) => ({
              municipioId: dados.municipioId || null,
              numeroJogo: p.numeroJogo ? Number(p.numeroJogo) : null,
              modalidadeCodigo: p.modalidadeCodigo,
              modalidadeNome: p.modalidadeNome,
              categoria: p.categoria,
              sexo: p.sexo,
              fase: p.fase || 'GRUPOS',
              grupo: p.grupo || null,
              dataEvento: p.dataEvento,
              horario: p.horario,
              local: p.local || null,
              escolaAId: p.escolaAId,
              escolaANome: p.escolaANome,
              escolaASigla: p.escolaASigla || null,
              escolaBId: p.escolaBId,
              escolaBNome: p.escolaBNome,
              escolaBSigla: p.escolaBSigla || null,
              placarA: 0,
              placarB: 0,
              status: 'AGENDADO',
              observacao: p.observacao || null,
            })),
          });
          partidasCriadas = batch.count;
        }

        result = { chaveamento, partidasCriadas };
        break;
      }

      default:
        return NextResponse.json({ success: false, error: `Entidade desconhecida: ${entidade}` }, { status: 400 });
    }

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    console.error('[API /api/eventos POST]', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Erro ao criar registro' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { entidade, id, dados } = body || {};

    if (!entidade || !id || !dados) {
      return NextResponse.json({ success: false, error: 'Payload inválido' }, { status: 400 });
    }

    let result: any;

    switch (entidade) {
      case 'noticia':
        result = await prisma.noticiaEvento.update({ where: { id }, data: dados });
        break;
      case 'cronograma':
        result = await prisma.cronogramaItem.update({ where: { id }, data: dados });
        break;
      case 'partida':
        result = await prisma.partidaEvento.update({ where: { id }, data: dados });
        break;
      case 'artilharia':
        result = await prisma.artilhariaEvento.update({ where: { id }, data: dados });
        break;
      case 'artilharia_atualizar_lote': {
        const itens: { id: string; gols: number }[] = Array.isArray(dados.itens) ? dados.itens : [];
        result = await Promise.all(
          itens.map((item) =>
            prisma.artilhariaEvento.update({
              where: { id: item.id },
              data: { gols: Math.max(0, Number(item.gols || 0)) },
            })
          )
        );
        break;
      }
      case 'medalha': {
        const medalhaAntes = await prisma.medalhaEvento.findUnique({ where: { id } });
        const updateData: Record<string, any> = { ...dados };
        if (updateData.escolaId && (!updateData.escolaNome || !updateData.escolaSigla)) {
          const esc = await prisma.escola.findUnique({
            where: { id: updateData.escolaId },
            select: { nome: true, sigla: true },
          });
          if (esc) {
            updateData.escolaNome = esc.nome;
            updateData.escolaSigla = esc.sigla || esc.nome;
          }
        }
        result = await prisma.medalhaEvento.update({ where: { id }, data: updateData });
        if (medalhaAntes) {
          await sincronizarNoticiasEAvisosDaMedalha(prisma, {
            medalhaAntes,
            medalhaDepois: result,
          });
        }
        break;
      }
      case 'aviso':
        result = await prisma.avisoTelao.update({ where: { id }, data: dados });
        break;
      case 'chaveamento': {
        const updateData: Record<string, any> = { ...dados };
        if (updateData.status === 'CONGELADO' && !updateData.congeladoEm) {
          updateData.congeladoEm = new Date();
        }
        result = await prisma.chaveamentoEvento.update({ where: { id }, data: updateData });
        break;
      }
      case 'partidas_atualizar_lote': {
        const itens: { id: string; dados: Record<string, any> }[] = Array.isArray(dados.itens) ? dados.itens : [];
        result = await Promise.all(
          itens.map((item) =>
            prisma.partidaEvento.update({
              where: { id: item.id },
              data: item.dados,
            })
          )
        );
        break;
      }
      default:
        return NextResponse.json({ success: false, error: `Entidade não atualizável: ${entidade}` }, { status: 400 });
    }

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    console.error('[API /api/eventos PATCH]', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Erro ao atualizar registro' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const entidade = searchParams.get('entidade');
    const id = searchParams.get('id');

    if (!entidade || !id) {
      return NextResponse.json({ success: false, error: 'Parâmetros entidade e id obrigatórios' }, { status: 400 });
    }

    switch (entidade) {
      case 'noticia':
        await prisma.noticiaEvento.delete({ where: { id } });
        break;
      case 'cronograma':
        await prisma.cronogramaItem.delete({ where: { id } });
        break;
      case 'partida':
        await prisma.partidaEvento.delete({ where: { id } });
        break;
      case 'artilharia':
        await prisma.artilhariaEvento.delete({ where: { id } });
        break;
      case 'medalha': {
        const medalhaAntes = await prisma.medalhaEvento.findUnique({ where: { id } });
        await prisma.medalhaEvento.delete({ where: { id } });
        if (medalhaAntes) {
          await sincronizarNoticiasEAvisosDaMedalha(prisma, {
            medalhaAntes,
            medalhaDepois: null,
          });
        }
        break;
      }
      case 'aviso':
        await prisma.avisoTelao.delete({ where: { id } });
        break;
      case 'chaveamento': {
        const excluirPartidas = searchParams.get('excluirPartidas') === '1';
        const ch = await prisma.chaveamentoEvento.findUnique({ where: { id } });
        if (ch && excluirPartidas) {
          const variantes = Array.from(
            new Set([
              ch.modalidadeCodigo,
              ch.modalidadeCodigo.replace(/_/g, '-'),
              ch.modalidadeCodigo.replace(/-/g, '_'),
            ])
          );
          await prisma.partidaEvento.deleteMany({
            where: {
              ...(ch.municipioId ? { municipioId: ch.municipioId } : { municipioId: null }),
              modalidadeCodigo: { in: variantes },
              categoria: ch.categoria,
              sexo: ch.sexo,
            },
          });
        }
        await prisma.chaveamentoEvento.deleteMany({ where: { id } });
        break;
      }
      default:
        return NextResponse.json({ success: false, error: `Entidade desconhecida: ${entidade}` }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[API /api/eventos DELETE]', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Erro ao excluir registro' },
      { status: 500 }
    );
  }
}
