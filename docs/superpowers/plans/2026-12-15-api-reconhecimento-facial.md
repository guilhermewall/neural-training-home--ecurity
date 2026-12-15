# API de Reconhecimento Facial (fase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** API local que cadastra pessoas autorizadas e diz, em imagem ou vídeo, quem é autorizado e quem não é.

**Architecture:** Monorepo pnpm com `apps/api`. As rotas Fastify dependem de duas interfaces, `FaceEngine` (modelo de rosto) e `PeopleStore` (SQLite), para que os testes de rota usem um motor falso e só os testes do motor carreguem o TensorFlow.

**Tech Stack:** Node 22, TypeScript 5.9, pnpm 12, Fastify 5, @fastify/multipart 10, better-sqlite3 13, sharp 0.35, @vladmandic/human 3.3, @tensorflow/tfjs-node 4.22, Vitest 5, ffmpeg, commitlint 21, husky 9.

**Spec:** `docs/superpowers/specs/2026-12-15-api-reconhecimento-facial-design.md`

## Global Constraints

- Plataforma: macOS arm64, Node 22. ESM, TypeScript `strict`.
- Nunca commitar na `main`. Cada Task: branch própria em worktree `.worktrees/<branch-sem-barra>`, um PR, squash merge.
- Push, abertura de PR e merge só com a autorização do usuário. A Task seguinte parte da `main` já com o merge.
- Conventional commits com escopo (`api`, `repo`, `spec`, `plan`). Terminar mensagens com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Fotos, assinaturas de rosto, banco e `.env` nunca vão para o Git.
- A foto original não é guardada. Na dúvida, "não autorizado".
- Limites: imagem 10 MB; vídeo 100 MB e 60 s; 1 quadro por segundo.
- Servidor escuta só em `127.0.0.1`. Toda rota exige o header `x-api-key`.
- Erros em JSON `{ "error": "<codigo>", "message": "<texto em português>" }`.

## Review Focus

- Foto HEIC do iPhone: recusada com 415 e mensagem pedindo JPG ou PNG (Task 2 e 4).
- Foto de celular girada por EXIF: o rosto é analisado em pé (Task 2).
- Banco sem ninguém cadastrado: todo rosto é "não autorizado" e `alert: true` (Task 5).
- Arquivo corrompido com nome de imagem ou vídeo: 415, nunca 500 (Task 5 e 6).
- Rosto muito pequeno no cadastro (menor lado < 80 px): 422 `face_too_small` (Task 4).

## Antes de começar (usuário)

Coloque em `test-photos/dev/`, na raiz do repositório principal, antes da Task 2:

- `person-a-1.jpg` e `person-a-2.jpg`: duas fotos diferentes suas, um rosto cada.
- `person-b.jpg`: outra pessoa (com consentimento), um rosto.
- `group.jpg`: as duas pessoas juntas.

Os testes leem a pasta pela variável `TEST_PHOTOS_DIR` e **falham** (não pulam) se faltar arquivo.

---

### Task 1: Base do repositório

**Branch:** `chore/monorepo-base` (antes: PR da branch `docs/design-fase-1` para a `main`)

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.nvmrc`, `commitlint.config.js`, `.husky/pre-commit`, `.husky/commit-msg`, `apps/api/package.json`, `apps/api/tsconfig.json`

**Interfaces:**
- Produces: `pnpm test`, `pnpm typecheck` na raiz; pacote `api` com os mesmos scripts.

- [ ] **Step 1:** `npm i -g pnpm@12`; criar o workspace (`apps/*`), com `packageManager` fixado no `package.json` e `.nvmrc` = `22`.
- [ ] **Step 2:** `.gitignore` com: `node_modules/`, `dist/`, `.env`, `data/`, `test-photos/`, `.worktrees/`, `*.db*`.
- [ ] **Step 3:** Instalar commitlint (`config-conventional`, regra `scope-enum: [api, repo, spec, plan]`) e husky. `pre-commit` falha se a branch atual for `main`; `commit-msg` roda o commitlint.
- [ ] **Step 4: Verificar as regras**

Run: `echo "arrumei coisas" | pnpm exec commitlint` → Expected: falha.
Run: `echo "feat(api): add people route" | pnpm exec commitlint` → Expected: passa.
Run, num repositório temporário na branch `main` com o mesmo `pre-commit`: `git commit --allow-empty -m "chore(repo): x"` → Expected: recusado.

- [ ] **Step 5:** `pnpm test` (com `--passWithNoTests`) e `pnpm typecheck` passam.
- [ ] **Step 6: Commit** `chore(repo): set up pnpm monorepo and commit rules`

### Task 2: Motor de reconhecimento facial

**Branch:** `feat/face-engine`. **Esta Task é o teste de viabilidade:** se `tfjs-node` não instalar ou o modelo não carregar, parar e perguntar ao usuário.

**Files:**
- Create: `apps/api/src/face/types.ts`, `apps/api/src/face/image.ts`, `apps/api/src/face/human-engine.ts`
- Test: `apps/api/test/face/image.test.ts`, `apps/api/test/face/human-engine.test.ts`

**Interfaces:**
- Produces:

```ts
export interface DetectedFace {
  box: { x: number; y: number; width: number; height: number };
  embedding: number[];
  score: number;
}
export interface FaceEngine {
  detect(image: Buffer): Promise<DetectedFace[]>;   // lança UnsupportedMediaError
  similarity(a: number[], b: number[]): number;     // 0..1
}
export class UnsupportedMediaError extends Error {}
export function normalizeImage(input: Buffer): Promise<Buffer>; // JPEG, em pé, maior lado <= 1920
export function createFaceEngine(): Promise<FaceEngine>;
```

- [ ] **Step 1:** Instalar `@tensorflow/tfjs-node`, `@vladmandic/human`, `sharp`; liberar os scripts de build em `allowBuilds` no `pnpm-workspace.yaml`.

Run: `pnpm --filter api exec node -e "require('@tensorflow/tfjs-node')"` → Expected: sai sem erro.

- [ ] **Step 2: Testes que falham**

```ts
// image.test.ts (imagens geradas com sharp no próprio teste)
test('applies EXIF orientation')       // 200x100 com orientation 6 -> saída 100x200
test('limits the longest side to 1920') // 4000x2000 -> 1920x960
test('rejects HEIC')                    // cabeçalho ftypheic -> UnsupportedMediaError
test('rejects corrupted bytes')         // Buffer.from('not an image') -> UnsupportedMediaError

// human-engine.test.ts (fotos de TEST_PHOTOS_DIR)
test('finds one face',        () => expect(a1).toHaveLength(1))
test('finds two faces',       () => expect(group).toHaveLength(2))
test('same person scores above threshold',  () => expect(sim(a1, a2)).toBeGreaterThan(0.6))
test('different person scores below',       () => expect(sim(a1, b)).toBeLessThan(0.6))
```

- [ ] **Step 3:** `pnpm --filter api test face` → Expected: FAIL (módulos não existem).
- [ ] **Step 4:** Implementar. No Human, ligar só `face.detector` e `face.description` (resto desligado), `modelBasePath` apontando para `node_modules/@vladmandic/human/models` via `file://`, até 20 rostos.
- [ ] **Step 5:** `TEST_PHOTOS_DIR=<raiz>/test-photos/dev pnpm --filter api test face` → Expected: PASS. Se os dois testes de semelhança falharem, reportar os valores medidos ao usuário antes de mudar o 0.6.
- [ ] **Step 6: Commit** `feat(api): add face detection engine`

### Task 3: Armazenamento de pessoas

**Branch:** `feat/people-store`

**Files:**
- Create: `apps/api/src/people/store.ts`
- Test: `apps/api/test/people/store.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Person { id: string; name: string; consentedAt: string; photoCount: number }
export interface KnownFace { personId: string; name: string; embedding: number[] }
export interface PeopleStore {
  create(input: { name: string; consentedAt: string }): Person;
  get(id: string): Person | undefined;
  list(): Person[];
  addEmbedding(personId: string, embedding: number[]): void;
  allEmbeddings(): KnownFace[];
  remove(id: string): boolean;
  close(): void;
}
export function openPeopleStore(path: string): PeopleStore;
```

- [ ] **Step 1: Testes que falham** (usar `':memory:'`)

```ts
test('creates and lists a person with photoCount 0')
test('counts embeddings and returns them unchanged')  // toEqual([0.1, -0.2, 0.3])
test('remove deletes the person and all embeddings')  // allEmbeddings() -> []
test('remove returns false for unknown id')
test('persists across reopen')                        // arquivo temporário
```

- [ ] **Step 2:** `pnpm --filter api test store` → FAIL.
- [ ] **Step 3:** Implementar com `better-sqlite3`: ids por `randomUUID()`, `foreign_keys=ON` com `ON DELETE CASCADE`, `secure_delete=ON`.
- [ ] **Step 4:** `pnpm --filter api test store` → PASS.
- [ ] **Step 5: Commit** `feat(api): persist people and face signatures`

### Task 4: Cadastro de pessoas

**Branch:** `feat/people-routes`

**Files:**
- Create: `apps/api/src/app.ts`, `apps/api/src/routes/people.ts`, `apps/api/test/fake-engine.ts`
- Test: `apps/api/test/routes/people.test.ts`

**Interfaces:**
- Consumes: `FaceEngine`, `UnsupportedMediaError`, `PeopleStore`.
- Produces: `buildApp(deps: { store: PeopleStore; engine: FaceEngine; apiKey: string; threshold: number }): FastifyInstance`; `createFakeEngine(facesByContent: Record<string, DetectedFace[]>): FaceEngine` (chave = texto do arquivo; a chave `*`, se existir, vale para qualquer outro conteúdo, como quadros de vídeo; sem ela, chave desconhecida lança `UnsupportedMediaError`).

Rotas: `POST /people` `{ name, consent: true }` → 201 `Person`; `GET /people` → 200 `Person[]`; `DELETE /people/:id` → 204; `POST /people/:id/photos` multipart campo `file` → 201 `{ personId, photoCount }`.

- [ ] **Step 1: Testes que falham**

```ts
test('401 unauthorized without or with wrong x-api-key')
test('400 consent_required when consent is not true')
test('400 invalid_name for blank name')
test('creates, lists and deletes a person')
test('404 person_not_found on delete and photo upload')
test('201 stores one embedding for a single face')
test('422 no_face')
test('422 multiple_faces')
test('422 face_too_small when min side < 80')
test('415 unsupported_media')   // mensagem contém "JPG ou PNG"
test('413 file_too_large above 10 MB')
```

- [ ] **Step 2:** `pnpm --filter api test people` → FAIL.
- [ ] **Step 3:** Implementar com Fastify e `@fastify/multipart`, arquivo só em memória.
- [ ] **Step 4:** `pnpm --filter api test people` → PASS.
- [ ] **Step 5: Commit** `feat(api): add people enrolment routes`

### Task 5: Reconhecimento em imagem

**Branch:** `feat/image-recognition`

**Files:**
- Create: `apps/api/src/recognition/match.ts`, `apps/api/src/routes/recognitions.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/test/recognition/match.test.ts`, `apps/api/test/routes/recognitions.test.ts`

**Interfaces:**
- Produces:

```ts
export interface FaceResult {
  box: DetectedFace['box'];
  authorized: boolean;
  person: { id: string; name: string } | null;
  similarity: number;   // melhor semelhança; 0 se não há cadastro
}
export function matchFace(face: DetectedFace, known: KnownFace[],
  similarity: FaceEngine['similarity'], threshold: number): FaceResult;
```

`POST /recognitions` multipart `file` → 200 `{ kind: 'image', status: 'ok' | 'no_face', alert: boolean, faces: FaceResult[] }`.

- [ ] **Step 1: Testes que falham**

```ts
test('picks the most similar person above threshold')
test('similarity equal to threshold is not authorized')
test('empty database: authorized false, person null, similarity 0')
test('image with known and unknown face sets alert true')
test('image with only known faces sets alert false')
test('no face: status no_face, alert false, faces []')
test('empty database sets alert true')
test('415 for corrupted file')
test('401 without api key')
```

- [ ] **Step 2:** `pnpm --filter api test recogni match` → FAIL.
- [ ] **Step 3:** Implementar; autorizado só se `similarity > threshold`.
- [ ] **Step 4:** Mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(api): recognize people in images`

### Task 6: Reconhecimento em vídeo

**Branch:** `feat/video-recognition`. Antes: `brew install ffmpeg`.

**Files:**
- Create: `apps/api/src/recognition/video.ts`
- Modify: `apps/api/src/routes/recognitions.ts`
- Test: `apps/api/test/recognition/video.test.ts`, `apps/api/test/routes/recognitions.test.ts`

**Interfaces:**
- Produces: `extractFrames(video: Buffer): Promise<{ second: number; image: Buffer }[]>`; `VideoTooLongError`.

Vídeo (`video/*`) responde `{ kind: 'video', status, alert, frames: [{ second, faces: FaceResult[] }] }`, só com quadros que têm rosto.

- [ ] **Step 1: Testes que falham** (vídeos gerados pelo teste com ffmpeg, fonte `testsrc`)

```ts
test('extracts one frame per second')          // 3 s -> seconds [0, 1, 2]
test('rejects video longer than 60s')          // VideoTooLongError -> 422 video_too_long
test('rejects corrupted bytes')                // UnsupportedMediaError -> 415
test('removes temporary files on success and failure')
test('rejects a playlist that references a URL') // UnsupportedMediaError
test('video with an unknown face sets alert true')  // rota, motor falso
test('413 above 100 MB')
```

- [ ] **Step 2:** `pnpm --filter api test video recogni` → FAIL.
- [ ] **Step 3:** Implementar: pasta temporária; `ffprobe` para a duração; `ffmpeg -protocol_whitelist file -i <in> -vf fps=1 frame_%04d.jpg`; argumentos em array (sem shell); apagar em `finally`.
- [ ] **Step 4:** Mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(api): recognize people in videos`

### Task 7: Servidor, avaliação e README

**Branch:** `feat/server-and-evaluation`

**Files:**
- Create: `apps/api/src/config.ts`, `apps/api/src/server.ts`, `apps/api/src/evaluation/summarize.ts`, `apps/api/scripts/evaluate.ts`, `.env.example`
- Modify: `README.md`
- Test: `apps/api/test/config.test.ts`, `apps/api/test/evaluation/summarize.test.ts`

**Interfaces:**
- Produces: `loadConfig(env): { apiKey: string; port: number; dbPath: string; threshold: number }` (padrões 3000, `data/people.db`, 0.6); `summarize(results: { expected: string | null; got: string | null }[]): { recognitionRate: number; strangersAccepted: number; misidentified: number; passed: boolean }`.

- [ ] **Step 1: Testes que falham**

```ts
test('refuses API_KEY missing or shorter than 16 chars')
test('applies defaults')
test('refuses MATCH_THRESHOLD outside 0..1')
test('passes with 0 strangers accepted and 90% recognized')
test('fails with 1 stranger accepted')
test('fails below 90%')
test('counts wrong identity as misidentified and fails')
```

- [ ] **Step 2:** `pnpm --filter api test config summarize` → FAIL.
- [ ] **Step 3:** Implementar. `server.ts` escuta em `127.0.0.1`. `evaluate.ts` lê `test-photos/eval/authorized/<nome>/{enroll,test}/*` e `test-photos/eval/strangers/*`, usa banco `':memory:'`, imprime o resumo e sai com código 1 se não passar. Scripts `pnpm dev` e `pnpm evaluate`.
- [ ] **Step 4:** Mesmo comando → PASS; `pnpm test && pnpm typecheck` → PASS.
- [ ] **Step 5: Teste de ponta a ponta:** subir com `pnpm dev`, cadastrar `person-a-1.jpg` com `curl`, enviar `person-a-2.jpg` (autorizado) e `person-b.jpg` (não autorizado).
- [ ] **Step 6:** README com instalação, `.env`, exemplos de `curl`, como avaliar e o aviso de que foto de foto engana o sistema.
- [ ] **Step 7: Commit** `feat(api): add server, evaluation script and docs`
