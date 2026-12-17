# Escribir temas en Markdown

Cada tema es un fichero `.md`. Puedes escribirlo con cualquier editor e importarlo en **Ajustes → Importar temas**. En [`ejemplos/astronomia.md`](../ejemplos/astronomia.md) hay uno completo.

| Nivel | Qué es |
|---|---|
| Cabecera | Nombre e `id` del tema |
| `##` | Región |
| `###` | Lugar: un concepto, con sus apuntes |
| `####` | Tarjeta: la pregunta |

```markdown
---
tema: Astronomía
id: astronomia
---

## Sistema solar

### Planetas rocosos
id: ast-rocosos
apuntes: Los cuatro más cercanos al Sol.

#### ¿Qué planeta es el más caliente?
id: ast-rocosos-01 · tipo: dato
- [ ] Mercurio
- [x] Venus
- [ ] Marte
> Su atmósfera densa atrapa el calor.
```

- Con opciones, la correcta va marcada con `[x]`. Órbita las baraja cada vez.
- Sin opciones, la tarjeta se responde de memoria.
- La respuesta o explicación va en las líneas que empiezan por `>`.
- `requiere: otro-lugar` indica qué conviene aprender antes.
- Pon siempre `id`. Si cambias el texto y vuelves a importar, la tarjeta conserva su historial.

## Tipos de tarjeta

| Tipo | Para qué |
|---|---|
| `dato` | Pregunta y respuesta, con opciones o sin ellas |
| `hueco` | Completar una frase; el hueco va entre `{{ }}` |
| `codigo` | Qué hace un fragmento; el código va en un bloque ` ``` ` |
| `entrevista` | Marcar las afirmaciones que darías en una respuesta |
| `lista` | Recordar varios elementos en orden |
| `aplicar` | Un reto que se corrige con criterios: uno por línea, con `- [ ]` |
| `crear` | Un proyecto que se entrega, también con criterios |

## Rutas

Una ruta recorre lugares en orden. Cada parada es el `id` de un lugar y una descripción:

```markdown
## Roadmap: Del Sol a las galaxias
id: ruta-cosmos

1. ast-rocosos | Los planetas más cercanos.
2. ast-gigantes | Más allá de Marte.
```
