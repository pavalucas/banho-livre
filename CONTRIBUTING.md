# Contribuindo com o Banho Livre

Obrigado por querer ajudar! O projeto vive de duas curadorias comunitárias — e as duas são fáceis.

## 1. Corrigir a localização de um ponto

As coordenadas vivem em **`data/coords.json`**, um ponto por entrada:

```json
{ "id": "copacabana--rua-santa-clara", "praia": "Copacabana",
  "referencia": "Em frente à Rua Santa Clara", "lat": -22.9732295, "lng": -43.1855419 }
```

- **Achou um marcador no lugar errado?** Abra o site, arraste o zoom até o ponto e pegue a coordenada correta (clique com o direito no Google Maps → "copiar coordenadas" — ordem: lat, lng).
- Edite `lat`/`lng` da entrada certa (o `id` é a chave — não mude), faça o PR.
- A linha da praia (`data/beaches.geojson`) se regenera das coordenadas: `npm run build-segments`.

**Antes de abrir o PR:** `npm run check-data` precisa passar (garante que o boletim atual casa com as coordenadas).

## 2. Melhorar uma tradução

As traduções vivem em **`data/translations.json`**, chaveadas pelo mesmo `id`:

```json
"copacabana--rua-santa-clara": "In front of Rua Santa Clara"
```

Referências sem tradução mostram o texto em português no site em inglês — preencher uma delas é um ótimo primeiro PR.

## Reportar erro nos dados

- **Status errado** (o INEA disse X e o site mostra Y) → template "Status errado" — a fonte da verdade é o boletim do INEA, não o site.
- **Localização errada** → template "Localização errada", ou um PR direto como acima.

## Rodando localmente

```bash
npm install && npm run dev   # http://localhost:4321
npm test                     # vitest
npm run build                # dist/
```

O robô semanal (`scripts/update-data.ts`) roda no CI: uma requisição por semana ao PraiaLimpa.net, com User-Agent identificável. Por favor, mantenha essa polidez nos seus scripts também.

## Expectativas de review

PRs de dados (`coords.json`, `translations.json`) costumam ser revisados no mesmo dia. Para código, rode `npm test && npm run build` antes de abrir o PR — ambos precisam passar.
