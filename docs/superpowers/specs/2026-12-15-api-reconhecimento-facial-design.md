# Design: API de reconhecimento de pessoas autorizadas (fase 1)

Status: aprovado em 2026-12-15.
Itens marcados com **(proposta)** foram decididos pelo Claude e podem ser mudados.

## Intenção

Um serviço de segurança que diz se quem aparece numa imagem ou vídeo é uma pessoa
autorizada. Primeiro uso: a família. Depois: casas, escritórios e outros locais.

## Objetivos da fase 1

- API em Node com TensorFlow.js.
- Cadastrar pessoas autorizadas a partir de fotos, usando um modelo de rosto já treinado.
- Receber imagem ou vídeo e responder, por rosto, "autorizado" (quem) ou "não autorizado".
- Projeto versionado com branches, worktrees e conventional commits.

## Fora da fase 1

- Treinar uma rede própria.
- Webcam e front-end (fase 2, em React/Next).
- Câmeras IP.
- Baixar fotos de redes sociais por link. As fotos vêm das próprias pessoas.
- Vários clientes ou empresas no mesmo servidor. **(proposta)**
- Detectar foto de foto ou tela (anti-spoofing). A fase 1 só avisa; não serve para
  liberar porta.

## O que não pode acontecer

- Um estranho ser aceito como autorizado com facilidade.
- Fotos ou assinaturas de rosto irem para o Git.

## Restrições

- Rosto é dado pessoal sensível (LGPD): cadastro só com consentimento, e a pessoa
  pode ser apagada por completo.
- Roda no Mac (arm64) com Node 22.
- O pacote `@tensorflow/tfjs-node` está na versão 4.22.0, sem publicação recente
  no npm. Instalação e carregamento do modelo são a primeira coisa a testar.

## Abordagens consideradas

**Reconhecimento**

| Abordagem | Ganho | Custo | Escolha |
|---|---|---|---|
| A. Modelo já treinado | Funciona cedo, poucas fotos por pessoa | Pouco aprendizado de treino | **Escolhida** |
| B. Treinar rede própria | Muito aprendizado | Fraca com poucas fotos | Não agora |
| C. A e depois B | Permite comparar | Mais tempo | Possível no futuro |

**Organização**

| Abordagem | Ganho | Custo | Escolha |
|---|---|---|---|
| Monorepo | Um histórico, uma regra | Mais configuração | **Escolhida** |
| Repositórios separados | Começo simples | Regras duplicadas | Não |
| Tudo no Next.js | Um projeto só | Reconhecimento pesado e nativo dentro do Next | Não |

## Como funciona

Cadastro: foto → detecta o rosto → gera a assinatura (vetor) → guarda no banco.
Reconhecimento: imagem → assinatura de cada rosto → compara com as guardadas →
acima do limite de semelhança é autorizado, abaixo não é.

### Endpoints **(proposta)**

| Método | Rota | Faz |
|---|---|---|
| POST | `/people` | Cria pessoa, com registro de consentimento |
| POST | `/people/:id/photos` | Adiciona foto de cadastro |
| GET | `/people` | Lista pessoas |
| DELETE | `/people/:id` | Apaga a pessoa e suas assinaturas |
| POST | `/recognitions` | Analisa uma imagem ou um vídeo |

### Regras **(proposta)**

- Foto de cadastro precisa ter exatamente um rosto; senão é recusada.
- A foto original é descartada; fica só a assinatura.
- Resposta por rosto: autorizado (pessoa e semelhança) ou não autorizado.
  A resposta traz `alert: true` se houver algum não autorizado.
- Sem rosto na imagem: resposta própria, "nenhum rosto".
- Vídeo: analisa 1 quadro por segundo e informa o instante de cada rosto.
  Limites: 60 s e 100 MB. Imagem: 10 MB.
- Na dúvida, "não autorizado". O limite de semelhança é configurável.
- Acesso protegido por uma chave de API em variável de ambiente.

## Tecnologia **(proposta)**

- TypeScript, pnpm workspaces (`apps/api`; `apps/web` na fase 2).
- Fastify, SQLite, Vitest.
- `@vladmandic/human` sobre `tfjs-node` para detectar e comparar rostos.
  Candidata: se não instalar ou carregar, escolher outra antes de seguir.
- `ffmpeg` para extrair quadros de vídeo.

## Git

- `main` sempre funcionando; nada é commitado direto nela.
- Uma branch por tarefa: `feat/...`, `fix/...`, `docs/...`, `chore/...`.
- Worktrees em `.worktrees/` (ignorada pelo Git).
- Conventional commits com escopo, verificados por commitlint e husky.
- Entrada na `main` por pull request com squash: um commit limpo por PR. **(proposta)**

## Como saber que deu certo

- Script de avaliação com fotos de teste que não foram usadas no cadastro
  (familiares e estranhos).
- Meta **(proposta)**: nenhum estranho aceito e pelo menos 90% dos autorizados
  reconhecidos.
- Fotos de teste ficam numa pasta ignorada pelo Git.

## Fica a cargo de quem implementa

Estrutura interna dos módulos, esquema do banco, formato exato do JSON e o valor
inicial do limite de semelhança (ajustado pela avaliação).
