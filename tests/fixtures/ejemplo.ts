import type { AppData } from '../../src/model';

const colors = ['#8fb8ff', '#b59cff', '#ffa47e', '#4be3a0', '#ffc65c', '#6fe0f0', '#ff8fc0'];
const names = ['C# del lenguaje', 'Memoria y GC', 'Async y concurrencia', 'ASP.NET Core', 'Datos', 'APIs', 'Diseño y arquitectura'];
const regionIds = ['cs', 'mem', 'asy', 'asp', 'dat', 'api', 'arq'];

export const starterData: AppData = {
  version: 1,
  REG: Object.fromEntries(regionIds.map((id, i) => [id, { n: names[i], c: colors[i], x: [90, 262, 180, 80, 268, 90, 262][i], y: [95, 95, 260, 410, 410, 555, 555][i], temaId: 'backend-net-middle' }])),
  LUG: [
    { id: 'valref', r: 'cs', n: 'Valor y referencia', x: 50, y: 75, e: 'dom', nv: 3, rec: 96 },
    { id: 'closure', r: 'cs', n: 'Closures', x: 95, y: 135, e: 'apr', nv: 1, rec: 74, req: ['valref'] },
    { id: 'gen', r: 'mem', n: 'Generaciones del GC', x: 232, y: 75, e: 'apr', nv: 1, rec: 81 },
    { id: 'thrtask', r: 'asy', n: 'Thread vs Task', x: 120, y: 245, e: 'apr', nv: 1, rec: 70 },
    { id: 'await', r: 'asy', n: 'async / await', x: 228, y: 245, e: 'apr', nv: 1, rec: 66, req: ['thrtask'] },
    { id: 'deadlk', r: 'asy', n: 'Deadlock con .Result', x: 255, y: 310, e: 'nue', nv: 0, rec: 0, req: ['await'] },
    { id: 'di', r: 'asp', n: 'DI y tiempos de vida', x: 60, y: 390, e: 'nue', nv: 0, rec: 0 },
    { id: 'nmas1', r: 'dat', n: 'Problema N+1', x: 300, y: 450, e: 'apr', nv: 2, rec: 85 },
    { id: 'solid', r: 'arq', n: 'SOLID', x: 235, y: 535, e: 'apr', nv: 1, rec: 78 },
  ],
  TAR: [
    { id: 1, l: 'thrtask', t: 'entrevista', q: 'En una entrevista: ¿qué diferencia hay entre un Thread y un Task?', afirm: [
      { t: 'Un Thread es un hilo del sistema operativo; crearlo es caro porque reserva su propia pila.', ok: true },
      { t: 'Cada Task crea siempre un Thread nuevo.', ok: false },
      { t: 'Un Task es una unidad de trabajo que normalmente se ejecuta en el ThreadPool.', ok: true },
      { t: 'Una Task que espera red o disco no ocupa ningún hilo mientras espera.', ok: true },
    ], r: 'Thread representa un hilo del sistema operativo. Task representa una operación que puede completarse en el futuro y normalmente usa el ThreadPool. La espera de I/O asíncrona no necesita bloquear un hilo.' },
    { id: 2, l: 'deadlk', t: 'codigo', q: '¿Qué pasa al bloquear con .Result una operación async en un hilo de interfaz?', code: 'var datos = CargarAsync().Result;', op: ['Muestra el resultado sin bloquear', 'Puede producir un deadlock', 'Siempre crea otro hilo'], ok: 1, r: 'El hilo queda bloqueado mientras la continuación puede estar esperando ese mismo contexto. Usa await de extremo a extremo.' },
    { id: 3, l: 'await', t: 'dato', q: '¿Qué hace ConfigureAwait(false)?', op: ['Ejecuta la tarea de forma síncrona', 'Evita capturar el contexto de sincronización para la continuación', 'Cancela la tarea'], ok: 1, r: 'La continuación no necesita volver al contexto capturado. En ASP.NET Core normalmente no hay un SynchronizationContext que capturar.' },
    { id: 4, l: 'di', t: 'entrevista', q: '¿Qué diferencia hay entre Transient, Scoped y Singleton en ASP.NET Core?', afirm: [
      { t: 'Transient crea una instancia cada vez que se solicita.', ok: true },
      { t: 'Scoped crea una instancia por petición HTTP.', ok: true },
      { t: 'Singleton mantiene una instancia durante la vida del contenedor.', ok: true },
      { t: 'Scoped siempre significa una instancia por hilo.', ok: false },
    ], r: 'Transient: por resolución. Scoped: por ámbito, normalmente una petición HTTP. Singleton: una instancia por contenedor y vida de la aplicación; debe ser segura ante concurrencia.' },
    { id: 5, l: 'nmas1', t: 'dato', q: '¿Qué es el problema N+1 en EF Core?', op: ['Una consulta inicial y otra por cada elemento para cargar relaciones', 'Un error al crear índices', 'Un tipo de deadlock'], ok: 0, r: 'Se evita cargando explícitamente lo necesario o proyectando con Select; comprueba el SQL generado y el tamaño real de los datos.' },
    { id: 6, l: 'solid', t: 'lista', q: 'Di los cinco principios SOLID.', r: 'Responsabilidad única, abierto/cerrado, sustitución de Liskov, segregación de interfaces e inversión de dependencias.' },
    { id: 7, l: 'gen', t: 'dato', q: '¿Cómo funcionan las generaciones del GC de .NET?', r: 'El GC agrupa objetos por supervivencia. Gen 0 se recoge con más frecuencia; los objetos que sobreviven pasan a generaciones superiores. Los objetos grandes se asignan en el Large Object Heap.' },
    { id: 8, l: 'closure', t: 'codigo', q: '¿Qué imprime este bucle en C# moderno?', code: 'var acciones = new List<Action>();\nfor (int i = 0; i < 3; i++) acciones.Add(() => Console.Write(i));\nacciones.ForEach(a => a());', op: ['012', '333', '000'], ok: 1, r: '333: las lambdas capturan la variable i, que al invocarlas vale 3.' },
  ],
  ROADMAPS: [{ id: 'rm1', nombre: 'Ruta del async', tema: 'Backend .NET middle', paradas: [
    { lugar: 'thrtask', dib: 'thrtask', desc: 'Thread: hilo de sistema operativo. Task: operación que puede completarse en el futuro.' },
    { lugar: 'await', dib: 'await', desc: 'await libera el hilo mientras espera I/O; no crea necesariamente un hilo nuevo.' },
    { lugar: 'deadlk', dib: 'deadlk', desc: 'Bloquear con .Result puede bloquear también la continuación que necesita el mismo contexto.' },
  ] }],
  CANDIDATURAS: [],
  S: { modoRespuesta: 'auto', hechasHoy: 0, meta: 20, racha: 0, rondasHechas: 0, revisiones: [], temas: ['Backend .NET middle'], sonido: true, vibracion: true },
};
