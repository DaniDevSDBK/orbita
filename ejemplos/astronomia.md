---
tema: Astronomía
id: demo-astronomia
nuevas_al_dia: 20
---

## Sistema solar

### Planetas rocosos
id: ast-rocosos
apuntes: Los cuatro más cercanos al Sol: Mercurio, Venus, la Tierra y Marte.

#### ¿Qué planeta es el más caliente del sistema solar?
id: ast-rocosos-01 · tipo: dato
- [ ] Mercurio
- [x] Venus
- [ ] Marte
- [ ] Júpiter
> Su atmósfera densa de dióxido de carbono atrapa el calor. Mercurio está más cerca del Sol, pero casi no tiene atmósfera.

#### ¿Por qué Marte se ve rojo?
id: ast-rocosos-02 · tipo: dato
> Por el óxido de hierro que hay en su superficie.

### Gigantes
id: ast-gigantes
requiere: ast-rocosos

#### ¿Cuál es el planeta más grande del sistema solar?
id: ast-gigantes-01 · tipo: dato
- [ ] Saturno
- [x] Júpiter
- [ ] Neptuno
- [ ] Urano
> Tiene más masa que todos los demás planetas juntos.

#### ¿De qué están hechos los anillos de Saturno?
id: ast-gigantes-02 · tipo: dato
> Sobre todo de trozos de hielo, con algo de polvo y roca.

### Lunas
id: ast-lunas
requiere: ast-gigantes

#### ¿Por qué vemos siempre la misma cara de la Luna?
id: ast-lunas-01 · tipo: dato
- [ ] Porque no gira
- [x] Porque tarda lo mismo en girar que en dar la vuelta a la Tierra
- [ ] Porque la otra cara está siempre a oscuras
> La otra cara también recibe luz del Sol.

## Estrellas

### Cómo brillan
id: ast-brillo

#### ¿De dónde sale la energía del Sol?
id: ast-brillo-01 · tipo: dato
> De la fusión nuclear: en su núcleo, el hidrógeno se convierte en helio.

### Color y temperatura
id: ast-color
requiere: ast-brillo

#### ¿Qué estrella está más caliente en su superficie?
id: ast-color-01 · tipo: dato
- [x] Una azul
- [ ] Una amarilla
- [ ] Una roja
> Cuanto más caliente, más azul es la luz que emite.

### Vida y muerte
id: ast-vida
requiere: ast-brillo

#### ¿En qué acabará convertido el Sol?
id: ast-vida-01 · tipo: dato
- [ ] En un agujero negro
- [x] En una enana blanca
- [ ] En una estrella de neutrones
> No tiene masa suficiente para lo demás.

### Agujeros negros
id: ast-agujeros
requiere: ast-vida

#### ¿Qué es el horizonte de sucesos?
id: ast-agujeros-01 · tipo: dato
> El límite a partir del cual ni la luz puede escapar.

## Galaxias

### La Vía Láctea
id: ast-via

#### ¿Qué forma tiene la Vía Láctea?
id: ast-via-01 · tipo: dato
- [ ] Elíptica
- [x] Espiral barrada
- [ ] Irregular
> Sus brazos salen de una barra de estrellas que cruza el centro.

### Distancias
id: ast-distancias
requiere: ast-via

#### ¿Qué mide un año luz?
id: ast-distancias-01 · tipo: dato
- [x] Una distancia
- [ ] Un tiempo
- [ ] Una velocidad
> Lo que recorre la luz en un año: unos 9,46 billones de kilómetros.

### Andrómeda
id: ast-andromeda
requiere: ast-distancias

#### ¿A qué distancia está Andrómeda?
id: ast-andromeda-01 · tipo: dato
> A unos 2,5 millones de años luz. Es la galaxia grande más cercana.

## Observar el cielo

### Fases de la Luna
id: ast-fases

#### Ordena las cuatro fases principales, empezando por la luna nueva.
id: ast-fases-01 · tipo: lista
> Luna nueva · Cuarto creciente · Luna llena · Cuarto menguante.

### Eclipses
id: ast-eclipses
requiere: ast-fases

#### ¿Qué ocurre en un eclipse de Sol?
id: ast-eclipses-01 · tipo: dato
- [x] La Luna se pone entre el Sol y la Tierra
- [ ] La Tierra se pone entre el Sol y la Luna
- [ ] El Sol se apaga un momento
> Solo puede pasar con luna nueva.

### Estaciones
id: ast-estaciones

#### Explica con un dibujo por qué hay estaciones.
id: ast-estaciones-01 · tipo: aplicar
- [ ] Dibujé el eje de la Tierra inclinado
- [ ] Puse la Tierra en dos puntos de su órbita
- [ ] Expliqué dónde llega la luz más directa
- [ ] Descarté la distancia al Sol como causa
> La causa es la inclinación del eje. En enero, con invierno en España, la Tierra está más cerca del Sol que en julio.

## Roadmap: Del Sol a las galaxias
id: ast-ruta

1. ast-rocosos | Cuatro mundos de roca junto al Sol.
2. ast-gigantes | Más allá, los gigantes.
3. ast-brillo | Qué enciende una estrella.
4. ast-vida | Cómo termina.
5. ast-via | Nuestra galaxia desde dentro.
6. ast-andromeda | La vecina grande.
