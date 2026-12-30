# Manifesto de mídia

**Tudo que o site serve hoje é conceitual.** O cenário foi modelado em código neste projeto e renderizado com three.js. Não há foto, vídeo nem corte real.

| Caminho em `public/` | Uso | Origem e licença | Situação | Dimensões | Ponto focal | Texto alternativo |
|---|---|---|---|---|---|---|
| `cena/desktop/000–095.webp` | Entrada no computador, recorte 16:9 | Original deste projeto (`studio/`) | Conceitual | 1600 × 900 | Começa em 86% 70% e centraliza | “Fachada escura com toldo, faixa tricolor no vidro e piso xadrez”, no quadro 000. Os demais são decorativos |
| `cena/mobile/000–071.webp` | Entrada no celular, recorte 1:2, cobre 9:16 | Original deste projeto | Conceitual | 720 × 1440 | Começa em 6% 62% e centraliza | O mesmo |
| `cena/faixa.webp` | Faixa que cruza a tela na passagem pelo vidro | Original (`studio/faixa.mjs`) | Decorativo | 320 × 787 | Centro | Vazio |
| `cena/ferramentas/*.webp` | Tesoura, máquina, pente, navalha, pincel, relógio, pomada, frasco | Original deste projeto | Conceitual | Fundo transparente | Centro | Nome da ferramenta quando acompanha o serviço ativo |
| `cena/cenas/*.webp` | Etapas do atendimento e galeria da demonstração | Original deste projeto | Conceitual, marcado “demonstração” na galeria | 900 × 1200, bancada 1200 × 900 | Centro | Escrito em cada foto |
| `icon.svg` | Ícone da aba | Original deste projeto | Faixa tricolor, não é brasão | 64 × 64 | – | – |

Fonte: Manrope, licença SIL OFL 1.1, servida pelo próprio site (`src/app/fonts/LICENSE-manrope.txt`).

A frase “Interpretação artística do interior” fica visível durante a cena.

## Se a imagem não carregar

| Situação | O que aparece |
|---|---|
| Quadros ainda baixando | O quadro 000, que já vem no HTML, e o quadro disponível mais próximo |
| Rede falha | Quadro 000. Texto, agenda e botão funcionam |
| Movimento reduzido, economia de dados ou rede 2G | Quadro 000 em uma tela só, sem rolagem longa |
| Sem JavaScript | Página estática com serviços e contatos |

## O que falta receber da casa

| Material | Para onde vai | Enquanto não chega |
|---|---|---|
| **Emblema em vetor** (SVG ou PDF) | Painel → Página → Abertura e marca | “Casa Modelo Barbearia” em texto no lugar do emblema. Não foi criado brasão alternativo |
| Foto atual da fachada, com autorização | Painel → Página → Abertura e marca | Cenário conceitual |
| Fotos de trabalhos, com autorização de quem aparece | Painel → Página → Galeria | A seção não aparece na instalação real |
| Retrato do Marco | Painel → Página → Profissional e sobre | O espaço some |

Uma foto pela abertura substitui a cena inteira sem mexer em código. O painel aceita um ponto focal para computador e outro para celular.

Para trocar o cenário por uma filmagem: exporte os quadros com os mesmos nomes e tamanhos, ajuste os cantos do emblema em `src/components/home/cena-*.json` e aumente `SCENE_VERSION` em `src/components/home/filme.ts`.