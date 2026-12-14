import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { JegdsRulesService } from '@/services/jegds-rules';
import {
  removerAtletasDeChaveamentos,
  sincronizarAtletaEmChaveamentosAtletismo,
} from '@/lib/chaveamento-sync';
import {
  INSCRICOES_ESCOLAS_BLOQUEADAS,
  MENSAGEM_BLOQUEIO_INSCRICOES,
  isOperadorAdminRequest,
} from '@/lib/inscricoes-lock';

export const preferredRegion = ['gru1'];

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const escolaId = searchParams.get('escolaId');
    const municipioId = searchParams.get('municipioId');
    const token = searchParams.get('token');
    const q = searchParams.get('q');

    if (token) {
      const atleta = await prisma.atleta.findFirst({
        where: {
          OR: [
            { crachaToken: token },
            { id: token },
            { matricula: token },
            { documentoNumero: token }
          ]
        },
        include: {
          escola: true,
          registrosControle: {
            orderBy: { timestamp: 'desc' }
          }
        }
      });
      return NextResponse.json({ success: true, data: atleta });
    }

    const where: any = {};
    if (municipioId && municipioId !== 'ALL') {
      where.municipioId = municipioId;
    }
    if (escolaId) {
      where.escolaId = escolaId;
    }
    if (q) {
      where.OR = [
        { nomeCompleto: { contains: q, mode: 'insensitive' } },
        { matricula: { contains: q, mode: 'insensitive' } },
        { crachaToken: { contains: q, mode: 'insensitive' } }
      ];
    }

    const atletas = await prisma.atleta.findMany({
      where,
      include: {
        escola: true,
        registrosControle: {
          orderBy: { timestamp: 'desc' }
        }
      },
      orderBy: { nomeCompleto: 'asc' }
    });

    return NextResponse.json({ success: true, data: atletas });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Erro ao buscar atletas' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    if (INSCRICOES_ESCOLAS_BLOQUEADAS && !isOperadorAdminRequest(request)) {
      return NextResponse.json(
        { success: false, error: MENSAGEM_BLOQUEIO_INSCRICOES, code: 'INSCRICOES_BLOQUEADAS' },
        { status: 403 }
      );
    }
    const body = await request.json();

    const nomeCompleto = typeof body.nomeCompleto === 'string' ? body.nomeCompleto.trim().toUpperCase() : '';
    if (!nomeCompleto) {
      return NextResponse.json(
        { success: false, error: 'Nome completo do aluno é obrigatório.' },
        { status: 400 }
      );
    }

    if (!body.escolaId) {
      return NextResponse.json(
        { success: false, error: 'Escola do aluno não informada.' },
        { status: 400 }
      );
    }

    const dataNascimento =
      JegdsRulesService.parseDataUTC(body.dataNascimento) ||
      new Date('2010-01-01T00:00:00Z');
    const categoriaFinal = (JegdsRulesService.calcularCategoria(dataNascimento).categoria ||
      body.categoriaCalculada ||
      body.categoria ||
      'INFANTIL') as any;

    let municipioId = body.municipioId;
    if (!municipioId && body.escolaId) {
      const esc = await prisma.escola.findUnique({ where: { id: body.escolaId } });
      if (esc) municipioId = esc.municipioId;
    }

    const isSemDoc = Boolean(body.semDocumento || body.documentoTipo === 'SEM_DOCUMENTO');
    const docTipoFinal = isSemDoc ? 'SEM_DOCUMENTO' : (body.documentoTipo || 'RG');
    const docNumeroFinal = isSemDoc ? (body.documentoNumero || 'SEM DOCUMENTO') : (body.documentoNumero || 'SEM DOCUMENTO');

    const atletaId = body.id || `atl-${Date.now()}`;
    const codigoOriginal = body.crachaToken || body.matricula || undefined;
    let crachaTokenFinal: string | undefined = codigoOriginal;
    let matriculaFinal: string | undefined = body.matricula || body.crachaToken || undefined;

    const gerarProximoCodigoLivre = async (baseCode: string) => {
      const prefixo = baseCode.replace(/-\d+$/, '') || 'JEGDS-2026';
      const existentes = await prisma.atleta.findMany({
        where: {
          OR: [
            { crachaToken: { startsWith: `${prefixo}-` } },
            { matricula: { startsWith: `${prefixo}-` } },
          ],
        },
        select: { crachaToken: true, matricula: true },
      });
      let maxSeq = 0;
      for (const row of existentes) {
        for (const val of [row.crachaToken, row.matricula]) {
          const m = val?.match(/(\d{4,})$/);
          if (m) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > maxSeq) maxSeq = n;
          }
        }
      }
      return `${prefixo}-${String(maxSeq + 1).padStart(4, '0')}`;
    };

    // Evita falha HTTP 500 por colisão de crachaToken (@unique) ou matrícula duplicada quando dois
    // navegadores/escolas geram o mesmo código sequencial offline ou concorrentemente.
    let atleta: any = null;
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      if (crachaTokenFinal) {
        const conflito = await prisma.atleta.findFirst({
          where: {
            OR: [
              { crachaToken: crachaTokenFinal },
              { matricula: crachaTokenFinal },
            ],
            NOT: { id: atletaId },
          },
          select: { id: true },
        });

        if (conflito) {
          const novoCodigo = await gerarProximoCodigoLivre(crachaTokenFinal);
          const eraMesmoCodigo = !matriculaFinal || matriculaFinal === crachaTokenFinal || matriculaFinal === codigoOriginal;
          crachaTokenFinal = novoCodigo;
          if (eraMesmoCodigo) {
            matriculaFinal = novoCodigo;
          }
        }
      }

      try {
        atleta = await prisma.atleta.upsert({
          where: { id: atletaId },
          update: {
            nomeCompleto,
            dataNascimento,
            sexo: body.sexo,
            semDocumento: isSemDoc,
            documentoTipo: docTipoFinal,
            documentoNumero: docNumeroFinal,
            crachaToken: crachaTokenFinal,
            matricula: matriculaFinal,
            turma: body.serieTurma || body.turma,
            tipoSanguineo: body.tipoSanguineo,
            fotoUrl: body.documentos?.foto3x4 || body.fotoUrl,
            documentoUrl: body.documentos?.documentoIdentidade || body.documentoUrl,
            escolaId: body.escolaId,
            municipioId: municipioId || undefined,
            categoria: categoriaFinal,
            consentimentoResponsavel: body.consentimentoResponsavel ?? true,
          },
          create: {
            id: atletaId,
            nomeCompleto,
            dataNascimento,
            sexo: body.sexo,
            semDocumento: isSemDoc,
            documentoTipo: docTipoFinal,
            documentoNumero: docNumeroFinal,
            crachaToken: crachaTokenFinal,
            matricula: matriculaFinal,
            turma: body.serieTurma || body.turma,
            tipoSanguineo: body.tipoSanguineo,
            fotoUrl: body.documentos?.foto3x4 || body.fotoUrl,
            documentoUrl: body.documentos?.documentoIdentidade || body.documentoUrl,
            escolaId: body.escolaId,
            municipioId: municipioId || undefined,
            categoria: categoriaFinal,
            consentimentoResponsavel: body.consentimentoResponsavel ?? true,
          }
        });
        break;
      } catch (err: any) {
        if (err?.code === 'P2002' && crachaTokenFinal && tentativa < 4) {
          const novoCodigo = await gerarProximoCodigoLivre(crachaTokenFinal);
          const eraMesmoCodigo = !matriculaFinal || matriculaFinal === crachaTokenFinal || matriculaFinal === codigoOriginal;
          crachaTokenFinal = novoCodigo;
          if (eraMesmoCodigo) {
            matriculaFinal = novoCodigo;
          }
          continue;
        }
        throw err;
      }
    }

    // Sincroniza as modalidades em que o atleta foi inscrito
    if (Array.isArray(body.modalidadesInscritas)) {
      const modalidadesDb = await prisma.modalidade.findMany({
        where: municipioId ? { OR: [{ municipioId }, { municipioId: null }] } : {}
      });

      const modalidadeIdsMantidas: string[] = [];

      for (const modInsc of body.modalidadesInscritas) {
        if (!modInsc || !modInsc.modalidadeCodigo) continue;

        let modDb = modalidadesDb.find(m => m.codigo === modInsc.modalidadeCodigo && m.municipioId === municipioId);
        if (!modDb) {
          modDb = modalidadesDb.find(m => m.codigo === modInsc.modalidadeCodigo);
        }
        if (!modDb) {
          modDb = await prisma.modalidade.create({
            data: {
              codigo: modInsc.modalidadeCodigo,
              nome: modInsc.modalidadeNome || modInsc.modalidadeCodigo,
              tipo: 'COLETIVA',
              dataEvento: new Date('2026-12-12T00:00:00Z'),
              prazoInscricao: new Date('2026-12-05T23:59:59Z'),
              municipioId: municipioId || undefined
            }
          });
        }

        modalidadeIdsMantidas.push(modDb.id);

        const provasArr = Array.isArray(modInsc.provas) ? modInsc.provas.filter(Boolean) : [];
        const provaStr = provasArr.length > 0 ? provasArr.join(',') : '';

        // Busca inscrições existentes para (atletaId, modalidadeId) para atualizar in-place
        // sem criar linhas duplicadas e preservando a equipe (Equipe A / Equipe B) já atribuída!
        const existentes = await prisma.inscricao.findMany({
          where: {
            atletaId: atleta.id,
            modalidadeId: modDb.id,
          },
          orderBy: { dataInscricao: 'desc' },
        });

        const determinarEquipeId = async (): Promise<string> => {
          const permiteDuasEquipes = modDb.codigo === 'futebol_campo' || modDb.codigo === 'futsal';
          const maxPorEquipe = modDb.maxAtletas || (modDb.codigo === 'futebol_campo' ? 22 : 10);
          const inscsMesmaCat = await prisma.inscricao.findMany({
            where: {
              escolaId: atleta.escolaId,
              modalidadeId: modDb.id,
              categoria: atleta.categoria,
              sexo: atleta.sexo,
              NOT: { atletaId: atleta.id },
            },
            select: { equipe: true },
          });

          const isEqB = (eq?: string | null) => Boolean(eq && /(-B|-eq2|__eq2|_2)$/i.test(eq));
          const eq1ChaveExistente = inscsMesmaCat.find((r) => r.equipe && !isEqB(r.equipe))?.equipe;
          const eq2ChaveExistente = inscsMesmaCat.find((r) => isEqB(r.equipe))?.equipe;
          const qtdEq1 = inscsMesmaCat.filter((r) => !isEqB(r.equipe)).length;

          const eq1Padrao = eq1ChaveExistente || `insc-${atleta.escolaId}-${modDb.codigo}-${atleta.categoria}-${atleta.sexo}-eq1`;
          if (permiteDuasEquipes && qtdEq1 >= maxPorEquipe) {
            return eq2ChaveExistente || `insc-${atleta.escolaId}-${modDb.codigo}-${atleta.categoria}-${atleta.sexo}-eq2`;
          }
          return eq1Padrao;
        };

        if (existentes.length > 0) {
          const principal = existentes[0];
          // Remove eventuais duplicatas antigas da mesma modalidade antes de atualizar a chave única prova
          if (existentes.length > 1) {
            await prisma.inscricao.deleteMany({
              where: {
                id: { in: existentes.slice(1).map((e) => e.id) },
              },
            });
          }
          const mesmaOrigem =
            principal.escolaId === atleta.escolaId &&
            principal.categoria === atleta.categoria &&
            principal.sexo === atleta.sexo &&
            Boolean(principal.equipe);
          const equipeFinal = mesmaOrigem ? principal.equipe! : await determinarEquipeId();

          await prisma.inscricao.update({
            where: { id: principal.id },
            data: {
              escolaId: atleta.escolaId,
              municipioId: atleta.municipioId,
              categoria: atleta.categoria,
              sexo: atleta.sexo,
              prova: provaStr,
              equipe: equipeFinal,
            },
          });
        } else {
          const equipeFinal = await determinarEquipeId();
          await prisma.inscricao.create({
            data: {
              id: `insc-${Date.now()}-${atleta.id}-${modDb.codigo}`,
              atletaId: atleta.id,
              modalidadeId: modDb.id,
              escolaId: atleta.escolaId,
              municipioId: atleta.municipioId,
              categoria: atleta.categoria,
              sexo: atleta.sexo,
              prova: provaStr,
              equipe: equipeFinal,
              status: 'PENDENTE',
            },
          });
        }
      }

      // Remove inscrições em modalidades que foram desmarcadas
      await prisma.inscricao.deleteMany({
        where: {
          atletaId: atleta.id,
          modalidadeId: { notIn: modalidadeIdsMantidas }
        }
      });

      const modAtl = body.modalidadesInscritas.find(
        (m: any) => (m?.modalidadeCodigo || '').toLowerCase().replace(/-/g, '_') === 'atletismo'
      );
      const provasAtletismo = modAtl
        ? Array.isArray(modAtl.provas)
          ? modAtl.provas.filter(Boolean)
          : []
        : null;
      await sincronizarAtletaEmChaveamentosAtletismo(prisma, {
        atletaId: atleta.id,
        municipioId: atleta.municipioId,
        categoriaAtual: atleta.categoria,
        sexoAtual: atleta.sexo,
        provasAtletismo,
      });
    } else {
      // Mesmo sem alterar modalidades, garante que categoria/naipe das inscrições existentes acompanhem a nova data
      await prisma.inscricao.updateMany({
        where: { atletaId: atleta.id },
        data: {
          categoria: atleta.categoria,
          sexo: atleta.sexo,
          escolaId: atleta.escolaId,
          municipioId: atleta.municipioId,
        },
      });

      const inscAtl = await prisma.inscricao.findFirst({
        where: {
          atletaId: atleta.id,
          modalidade: { codigo: 'atletismo' },
        },
        select: { prova: true },
      });
      await sincronizarAtletaEmChaveamentosAtletismo(prisma, {
        atletaId: atleta.id,
        municipioId: atleta.municipioId,
        categoriaAtual: atleta.categoria,
        sexoAtual: atleta.sexo,
        provasAtletismo: inscAtl
          ? (inscAtl.prova || '').split(',').map((p) => p.trim()).filter(Boolean)
          : null,
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        ...atleta,
        dataNascimento: JegdsRulesService.extrairDataISO(atleta.dataNascimento),
        categoriaCalculada: atleta.categoria,
        modalidadesInscritas: body.modalidadesInscritas || []
      }
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Erro ao salvar atleta' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    if (INSCRICOES_ESCOLAS_BLOQUEADAS && !isOperadorAdminRequest(request)) {
      return NextResponse.json(
        { success: false, error: MENSAGEM_BLOQUEIO_INSCRICOES, code: 'INSCRICOES_BLOQUEADAS' },
        { status: 403 }
      );
    }
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const matricula = searchParams.get('matricula');
    const documento = searchParams.get('documento');

    if (!id && !matricula && !documento) {
      return NextResponse.json({ success: false, error: 'Identificador do atleta não informado' }, { status: 400 });
    }

    // Busca o atleta no banco por id, crachaToken, matricula ou documento
    const whereOr: any[] = [];
    if (id) {
      whereOr.push({ id });
      whereOr.push({ crachaToken: id });
      whereOr.push({ matricula: id });
    }
    if (matricula) {
      whereOr.push({ matricula });
      whereOr.push({ crachaToken: matricula });
    }
    if (documento && documento.toUpperCase() !== 'SEM DOCUMENTO' && documento.toUpperCase() !== 'SEM DOC') {
      whereOr.push({ documentoNumero: documento });
    }

    const atletasDb = await prisma.atleta.findMany({
      where: { OR: whereOr },
      select: { id: true, matricula: true, crachaToken: true }
    });

    const targetIds = Array.from(new Set([
      ...(id ? [id] : []),
      ...atletasDb.map(a => a.id)
    ]));

    if (targetIds.length > 0) {
      // Remove dependências primeiro para evitar violações de integridade referencial
      await prisma.registroControle.deleteMany({
        where: { atletaId: { in: targetIds } }
      });

      await prisma.inscricao.deleteMany({
        where: { atletaId: { in: targetIds } }
      });

      await prisma.atleta.deleteMany({
        where: { id: { in: targetIds } }
      });

      await removerAtletasDeChaveamentos(prisma, targetIds);
    }

    return NextResponse.json({ success: true, message: 'Atleta removido com sucesso', deletedIds: targetIds });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Erro ao remover atleta' },
      { status: 500 }
    );
  }
}
