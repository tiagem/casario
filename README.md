# Casario

Jogo criativo de construção de casas em 3D, para o telemóvel na horizontal. Sem dinheiro nem limites.

**Jogar:** https://casario-tan.vercel.app

- **Jogar no computador:** `npm start` e abrir http://localhost:8080
- **Testes:** `npm test`
- **Publicar:** é um site estático, sem compilação. Copia a pasta para qualquer alojamento com HTTPS (GitHub Pages, Netlify, Cloudflare Pages). O HTTPS é obrigatório para instalar e jogar sem internet.
- **Ao publicar uma versão nova:** muda `VERSAO` em `sw.js`, senão os telemóveis continuam com a antiga.

| Ficheiro | Conteúdo |
| --- | --- |
| `src/catalog.js` | Móveis, portas, janelas, plantas e vedações, modelados em código |
| `src/catalog2.js` | Coleções temáticas |
| `src/materials.js` | Padrões de paredes, chãos e telhados |
| `src/surfaces.js` | Madeira, tecido, metal e folhas das peças; relva |
| `src/house.js` | Geometria de paredes, chãos e telhados |
| `src/ops.js`, `src/rooms.js`, `src/store.js` | Regras de construção, divisões, desfazer e refazer |
| `src/world.js` | Cena 3D, luz e câmara |
| `src/tools.js`, `src/ui.js` | Gestos e interface |
| `src/walk.js` | Visita a pé |
| `src/terrain.js`, `src/weather.js` | Relevo, estações, neve, chuva e folhas |
| `src/gi-worker.js`, `src/gi.js` | Iluminação global por traçado de raios |
| `src/post.js`, `src/shading.js` | Reflexos no ecrã, oclusão ambiente, brilho e cor |
| `src/life.js` | Animais, máquinas, partículas, gravidade e bolas |

Inclui three.js (MIT), ícones Lucide (ISC) e a fonte Bricolage Grotesque (OFL).
