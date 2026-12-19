/**
 * El contrato entre el motor y sus caras.
 *
 * El bucle NO imprime: emite. En cuanto el agente tiene dos caras --terminal y
 * navegador-- imprimir dentro del motor obliga a duplicarlo, y esa es la
 * diferencia entre un motor y un guion.
 *
 * Que sea una union discriminada y no un objeto suelto es el unico beneficio
 * de TypeScript que se traduce directamente en menos fallos. En el v1 (Python)
 * eran trece formas de dict y la interfaz adivinaba cual le llegaba; costo un
 * bug real: un `resultado` sin su `herramienta` delante y la interfaz no
 * pintaba nada -- el agente parecia colgado, y solo se veia en el navegador,
 * que es donde trabaja todo el mundo. Aqui, anadir un evento y no pintarlo no
 * compila.
 */

import type { AdjuntoVisto } from "./ventana/adjuntos.js";

export type EstadoDePaso = "pendiente" | "haciendo" | "hecho";

export interface PasoDelPlan {
  texto: string;
  estado: EstadoDePaso;
}

export type Evento =
  /**
   * Empieza el turno. Lleva lo que la cara necesita para pintar la cabecera.
   *
   * `soloPlan` va aqui y no se deduce en la cara: si el usuario no ve que esta
   * en modo plan, leera "no hizo nada" como que el agente falló.
   */
  | { tipo: "inicio"; modelo: string; carpeta: string; pasos?: number; permitidos: string[];
      soloPlan: boolean }
  /**
   * Arranca una vuelta del bucle. `n` es el paso COBRADO, no la vuelta. `de` (y
   * `pasos` en `inicio`), el tope: un motor que no lo tiene (Claude Code, plan del
   * 16-11) no lo pone, y las caras no se inventan uno.
   */
  | { tipo: "paso"; n: number; de?: number }
  | { tipo: "plan"; paso: number; pasos: PasoDelPlan[] }
  /** Un trozo de texto segun se genera. Sale antes de que la respuesta acabe. */
  | { tipo: "trozo"; paso: number; texto: string }
  /**
   * Un trozo de lo que el modelo razona antes de contestar (DeepSeek lo manda).
   * Solo se ensena: no vuelve al historial ni se le reenvia al modelo.
   */
  | { tipo: "pensando"; paso: number; texto: string }
  /**
   * El modelo empezo a escribir una llamada a `nombre`, y `ruta` en cuanto se lee
   * entera en lo que va llegando: la linea de actividad dice «Creando index.html»
   * mientras escribe el archivo (usuario, 18-11, con su captura de Claude Code).
   * `archivoNuevo` lo pone el bucle, que ve la carpeta. Solo con un proveedor que
   * manda las llamadas a trozos: [medido, 18-11] NVIDIA con Nemotron 3 Ultra la manda
   * entera al final (nombre y 1.072 caracteres en un trozo, tras 5,1 s callado), y ahi
   * sale justo antes de ejecutarla. No es lo escrito: eso es su `herramienta`.
   */
  | { tipo: "preparando"; paso: number; nombre: string; ruta?: string; archivoNuevo?: boolean }
  /** El parrafo cerrado. La cara sabe que ya no crece. */
  | { tipo: "textoFin"; paso: number; texto: string }
  /**
   * Va SIEMPRE antes de su `resultado`. Ver `eventosRotos`.
   *
   * `archivoNuevo`: un `escribir_archivo` donde aun no hay archivo. La cara dice
   * «Creando» y no «Escribiendo» mientras corre, como Claude Code (usuario,
   * 03-11-2026); al acabar ya lo dice el `cambio`.
   *
   * `descripcion`: lo que hace un `correr`, en palabras del modelo (el Bash de Claude
   * Code trae la suya). La ventana la pone de titulo de la fila y ensena el comando al
   * abrirla, como Claude Code (usuario, 18-11-2026). Solo `correr`, ya en una linea y
   * con tope (`descripcionDeComando`); sin ella, la fila es el comando, como antes.
   */
  | { tipo: "herramienta"; paso: number; nombre: string; pista: string; archivoNuevo?: boolean; descripcion?: string }
  /**
   * `texto`, lo que lee el modelo; `datos`, lo que el resultado dice de si (si fallo,
   * el codigo de un `correr`, de que esta hecho el texto...): las caras pintan por
   * ellos, nunca por el texto (`DatosDeResultado`).
   *
   * `cambio`, lo que `escribir_archivo` o `editar_archivo` le hicieron al archivo,
   * contado como un diff: el «+10 −13» y lo que se ensena al abrir la fila. Solo si
   * se escribio de verdad: un ERROR no lo trae.
   */
  | { tipo: "resultado"; paso: number; nombre: string; texto: string; datos: DatosDeResultado; cambio?: CambioDeArchivo }
  | { tipo: "aviso"; texto: string }
  /**
   * El punto de retorno, en cuanto existe. No espera al cierre: un Ctrl+C a
   * mitad del turno dejaria la carpeta cambiada y al usuario sin el hash.
   */
  | { tipo: "punto"; punto: string }
  /**
   * Contesto con texto sin haber trabajado --como mucho leyo, busco o listo--:
   * no es un agente distraido, es la respuesta a un saludo o a una pregunta.
   */
  | { tipo: "charla"; paso: number; texto: string; uso?: UsoDelTurno }
  /**
   * Lleva el punto de retorno si lo hubo: sin el, no hay a donde volver.
   *
   * `resumenYaEnsenado` dice que el resumen es un texto que ya salio en este
   * turno como `textoFin`: el cierre con texto tras trabajar, o un `terminar`
   * que repite el texto de su misma respuesta. La cara no lo vuelve a pintar,
   * pero el `resumen` va igual: es lo que devuelve el turno. [visto por el
   * usuario, 27-09-2026] Sin la marca, la ventana ensenaba el texto dos veces,
   * como prosa y bajo «Hecho». Obligatorio, para que un `fin` nuevo tenga que
   * decidirlo.
   */
  | { tipo: "fin"; resumen: string; resumenYaEnsenado: boolean; tocados: string[]; pasosUsados: number;
      punto?: string; cambios?: ResumenDeCambios; uso?: UsoDelTurno }
  /**
   * Tambien lleva el punto. Un turno que se agota o un API que se cae dejan lo
   * escrito en el disco, y es justo cuando mas falta hace el boton de deshacer.
   */
  | { tipo: "error"; texto: string; tocados?: string[]; pasosUsados?: number;
      punto?: string; cambios?: ResumenDeCambios; uso?: UsoDelTurno }
  /**
   * La persona corto el turno (el Ctrl+C del chat). No es un `error`: nada
   * fallo, y pintarlo como fallo haria dudar de un agente que obedecio. Lleva
   * lo mismo que un cierre, porque lo escrito hasta el corte sigue en el disco.
   * `gasto` va siempre y en palabras: si se corto pidiendo, esa peticion puede
   * estar cobrada sin que el proveedor dijera cuanto (ver `describirAlCortar`).
   *
   * `pudoTocar` dice si en el turno llego a ejecutarse algo que no solo lee.
   * No sale de `tocados`: esa lista solo cuenta las herramientas de archivos, y
   * `correr` escribe sin pasar por ella.
   */
  | { tipo: "cancelado"; tocados: string[]; pudoTocar: boolean; pasosUsados: number; gasto: string;
      punto?: string; cambios?: ResumenDeCambios };

/**
 * Lo que cambio en el disco durante el turno, contado por el punto de retorno.
 *
 * Se define aqui y no se importa de `puntos.ts` a proposito: el contrato entre
 * el motor y sus caras no depende de nadie, para que una cara nueva pueda
 * escucharlo sin arrastrar git.
 */
/**
 * Lo que costo el turno en tokens.
 *
 * Se define aqui y no se importa de `uso.ts` por lo mismo que
 * `ResumenDeCambios`: el contrato entre el motor y sus caras no depende de
 * nadie. Y lleva `texto` ya dicho en palabras para que la terminal y el banco
 * lo cuenten IGUAL: dos sitios que lo describan distinto acaban en dos tablas
 * que no se pueden comparar.
 */
export interface UsoDelTurno {
  entrada: number;
  salida: number;
  total: number;
  razonamiento?: number;
  cacheados?: number;
  /** Hay numeros, pero falta algun paso que el proveedor no informo. */
  parcial: boolean;
  texto: string;
}

export interface ResumenDeCambios {
  archivos: number;
  anadidas: number;
  quitadas: number;
  rutas: string[];
  /** Ya dicho en palabras, para que todas las caras lo cuenten igual. */
  texto: string;
  /**
   * Cada archivo, para la tarjeta «Editó 2 archivos» del cierre (usuario, 18-11, con
   * una captura de Claude Code). Lo pone el cierre de un turno con punto; deshacer y
   * su previa no lo necesitan, y pueden traerlo sin diffs.
   */
  porArchivo?: ArchivoCambiado[];
}

/**
 * Un archivo que cambio desde el punto. Las cuentas son las de git (`--numstat`), las
 * mismas que el total; el diff, el neto desde el punto (`diferencia`), como el de una
 * escritura, y con su `creado`. Sin diff, `sinVer` dice por que: un binario, un
 * archivo de claves (su diff llevaria las claves a la ventana), uno enorme, o pasado
 * el tope de archivos (`archivosCambiados`, en `puntos.ts`).
 */
export interface ArchivoCambiado {
  ruta: string;
  /** null en un binario: git no le cuenta lineas. */
  anadidas: number | null;
  quitadas: number | null;
  cambio?: CambioDeArchivo;
  /** Estaba en el punto y ya no esta. */
  borrado?: true;
  sinVer?: string;
}

/**
 * Una linea del diff de un archivo. `n` es su numero en el archivo NUEVO (`=` y
 * `+`), y en el viejo la que se quito (`-`), como el margen de un editor.
 */
export interface LineaDeCambio {
  tipo: "+" | "-" | "=";
  n: number;
  texto: string;
}

/**
 * Lo que una herramienta de archivos le hizo a UN archivo, contado linea a linea
 * por `diferencia.ts`. Aqui y no alli por lo mismo que `ResumenDeCambios`: el
 * contrato no depende de nadie, y la ventana solo importa tipos.
 */
export interface CambioDeArchivo {
  /** No existia: lo creo. */
  creado: boolean;
  anadidas: number;
  quitadas: number;
  /** Los trozos que cambian con unas lineas de alrededor, ya recortados (`sinEnsenar`). */
  tramos: LineaDeCambio[][];
  /** Lineas de los tramos que no caben y no se ensenan. Las cuentas si las incluyen. */
  sinEnsenar: number;
  /**
   * Eran tan distintos que no se compararon linea a linea: lo de en medio cuenta
   * entero como quitado y anadido, y las cuentas pueden pasarse. Se dice, no se
   * ensena como exacto (un hueco no es un cero, ni una cota un dato).
   */
  aproximado: boolean;
}

/**
 * Lo que una herramienta dice de su resultado APARTE del texto que lee el modelo:
 * si fallo, con que codigo acabo un `correr`, si paso a segundo plano, donde esta su
 * salida guardada, y de que esta hecho el texto. Lo pone quien lo sabe (la caja, el
 * ejecutor, el bucle) al escribir el texto, y lo leen el bucle, la sesion y las caras.
 *
 * Hasta el 15-11-2026 todo eso se sacaba DEL TEXTO: «empieza por ERROR», la cabecera
 * «codigo de salida: N», la frase del segundo plano, la forma de la ruta de una salida
 * guardada. Cada frase nueva de una herramienta era un sitio mas donde equivocarse, y
 * de ahi salieron tres fallos el 07 y el 08-11. El texto ya no se mira: solo al leer
 * un hilo guardado antes de que hubiera datos (`resultados-viejos.ts`), una vez.
 *
 * Aqui y no en otro sitio por lo mismo que `CambioDeArchivo`: el contrato entre el
 * motor y sus caras no depende de nadie, y la ventana solo importa tipos.
 */
export interface DatosDeResultado {
  /**
   * Si se pinta como fallo: un `ERROR` de la herramienta o del bucle, o un `correr`
   * que no acabo con 0 y no siguio en segundo plano.
   */
  fallo: boolean;
  /** Solo `terminar`: el que cerro el turno. Al reabrir un hilo, su resumen se ensena; el frenado y el no ejecutado, no. */
  cierra?: true;
  /** Solo `correr`. */
  correr?: DatosDeCorrer;
  /**
   * Solo `leer_archivo` que devolvio contenido (no el indice ni un error): las
   * lineas que devolvio y cuantas tiene el archivo. La ventana dice el trozo
   * («Leído estilo.css (1–30, 31–60)», como Claude Code; usuario, 18-11-2026).
   */
  lectura?: { desde: number; hasta: number; total: number };
  /**
   * De que esta hecho el texto, en orden y por su largo: suman lo que el texto. Lo
   * que no sea `texto` lo trata alguna cara de otra forma (ver `QueEsElTramo`).
   */
  tramos: TramoDeResultado[];
}

export interface DatosDeCorrer {
  /**
   * El codigo con el que acabo la linea, o null si no acabo con uno: un `ERROR` (un
   * rechazo, un corte, el plazo), lo que mato una senal, lo que paso a segundo plano.
   */
  codigo: number | null;
  /** Si no acabo en su plazo y sigue en segundo plano: ni ha fallado ni ha demostrado nada. */
  segundoPlano: boolean;
  /** La ruta de su salida guardada (`salidas.ts`), como la ve el modelo, si el resultado la nombra. */
  salida?: string;
}

/**
 * Lo que es cada tramo del texto de un resultado:
 * - `texto`: lo de la herramienta (lo leido, lo que imprimio, la razon de un ERROR);
 * - `marco`: lo que pone `enmarcarSiDaOrdenes` alrededor de un texto que da ordenes
 *   (el aviso delante y la raya del final). La terminal ensena entero el de delante;
 * - `nota`: una nota de escuadron delante de como acabo un `correr` (donde esta su
 *   salida entera, el aviso de un `cd` que ya no existe), lo que le sirve a la
 *   persona. La terminal las saca y las pone detras;
 * - `notaDelModelo`: el resto de la nota de delante, como leer la salida guardada: la
 *   terminal lo cambia por « …)»;
 * - `codigo`: la linea que solo dice el codigo de salida, con su salto: la ventana
 *   ya lo pone junto al comando, y no la repite;
 * - `loDiceElDiff`: de escribir y editar, lo que el diff de la ventana ya cuenta (la
 *   primera linea, el recuento de caracteres, la zona editada): no se repite debajo.
 */
export type QueEsElTramo = "texto" | "marco" | "nota" | "notaDelModelo" | "codigo" | "loDiceElDiff";

export interface TramoDeResultado {
  es: QueEsElTramo;
  largo: number;
}

export type AlEvento = (evento: Evento) => void;

/**
 * Lo que dice la sesion (`sesion.ts`) ademas de lo que dice el motor: lo que
 * rodea a los turnos y no es de ninguno.
 *
 * Aparte de `Evento` a proposito: el motor no sabe de colas ni de personas, y
 * `pintarEnTerminal` sigue pudiendo exigir que cada evento del motor tenga su
 * caso. Una cara que escucha la sesion tiene que pintar los dos.
 */
export type EventoDeSesion =
  | Evento
  /**
   * Lo que escribio la persona, al empezar a atenderlo (no al llegar: puede
   * esperar en la cola). Los archivos que adjunto van aparte, solo su ficha: el
   * contenido lo ve el modelo, y en pantalla taparia lo que escribio.
   * `cuando`, la hora (ISO) en que se empezo a atender: el «Hace 26 minutos» de la
   * ventana. Al repintar, la que guardo el hilo (`horas`); uno de antes no la trae.
   */
  | { tipo: "usuario"; texto: string; adjuntos?: AdjuntoVisto[]; cuando?: string }
  /** Se uso un comando guardado: el encargo no es lo que se escribio tal cual. */
  | { tipo: "comando"; nombre: string }
  /** Un `/comando` que no existe. No llega al modelo; `texto` dice cuales hay. */
  | { tipo: "sinComando"; texto: string }
  /**
   * Se pregunta antes de borrar, antes de una linea de `correr` con programas de
   * fuera de la lista (`correr`; `detalle` es entonces la linea, tal cual), o antes
   * de salir de la carpeta de trabajo (`fuera`). Se contesta con `responder`, o con
   * una linea en la terminal.
   */
  | {
      tipo: "permiso";
      detalle: string;
      correr?: {
        programas: string[];
        /** Si vale «no volver a preguntar por estos aqui». */
        guardable: boolean;
        aviso: string;
      };
      /**
       * Una herramienta que sale de la carpeta de trabajo (usuario, 02-11): sus rutas
       * reales y para que, y las carpetas que se aprueban con «no volver a preguntar»
       * (en esta conversacion). `comando`, la linea si es `correr`.
       */
      fuera?: {
        herramienta: string;
        rutas: Array<{ ruta: string; acceso: "leer" | "escribir" }>;
        carpetas: string[];
        guardable: boolean;
        aviso: string;
        comando?: string;
      };
      /** Consulta web (`leer_url`): la URL exacta y el dominio aprobable para la conversacion. */
      web?: {
        url: string;
        dominio: string;
        guardable: boolean;
        aviso: string;
      };
    }
  /** Acabo un turno, salga como salga. `hilo` es su id si se pudo guardar. */
  | { tipo: "listo"; hilo: string | null }
  /**
   * La carpeta volvio a como estaba antes de un mensaje (el boton de la
   * ventana). Solo los archivos: la conversacion sigue. `rescate` es como
   * estaba justo antes de volver: volver a el es rehacer, y vale hasta el turno
   * siguiente. `cambios`, lo que volvio atras.
   */
  | { tipo: "deshecho"; rescate: string; antesDe: string; cambios: ResumenDeCambios }
  /** Se volvio a un rescate: lo deshecho esta otra vez. `rescate` es el que se uso. */
  | { tipo: "rehecho"; rescate: string; cambios: ResumenDeCambios }
  /** No hay nada en la cola: se espera a la persona. */
  | { tipo: "esperando" };

/**
 * Lo primero que recibe una ventana al conectarse, y otra vez cada vez que
 * empieza una conversacion (nueva o retomada): lo que venga detras es de ESTA
 * sesion, y lo que habia pintado ya no vale.
 */
export interface Saludo {
  tipo: "hola";
  /** Sube con cada conversacion nueva: la ventana sabe cuando borrar lo pintado. */
  sesion: number;
  carpeta: string;
  modelo: string;
  soloPlan: boolean;
  /** El aspecto de la ventana. La pagina ya lo trae al cargar; esto es para quien sigue abierta. */
  tema: Tema;
  /** Lo que va detras en cada tema, y la imagen de la persona si hay. Como `tema`, la pagina ya trae el de ahora. */
  fondo: EstadoDelFondo;
  /** Si al conectarse ya hay un turno en marcha. */
  ocupada: boolean;
  /**
   * La conversacion guardada que esta abierta, con su nombre (que puede ser uno
   * puesto a mano), o null si es nueva y aun no se guardo: la ventana la marca
   * en la lista y pone su nombre arriba, tambien tras recargar.
   */
  hilo: { id: string; titulo: string } | null;
  /**
   * Como se llama a la CLI en esta maquina, para las ordenes que se copian
   * (deshacer). Lo sabe quien arranca el servidor; ver `LLAMADA` en `cli.ts`.
   */
  llamada: string;
  /** Lo que el agente puede hacer en esta carpeta: el inicio de la ventana lo ensena (`Sesion.ficha`). */
  ficha: FichaDeCarpeta;
  /**
   * El nombre que la persona le puso a esta carpeta en la app, o null: se ve el
   * de la carpeta (usuario, 16-11-2026, «Cambiar nombre» del lateral). Cambia
   * con `CambioDeNombre`.
   */
  nombre: string | null;
  /** Si el servidor puede abrir la carpeta en el explorador de archivos: si no, «Mostrar en la carpeta» no se ofrece. */
  puedeMostrar: boolean;
}

/**
 * Lo que el agente puede hacer en una carpeta, dicho antes del primer mensaje
 * (usuario, 06-11: el inicio del tema oscuro). Todo sale de lo que la maquina
 * hace de verdad, y se lee otra vez en cada conversacion: una ficha que dijera
 * algo que la caja no cumple le mentiria a la persona.
 */
export interface FichaDeCarpeta {
  /** Donde leen y escriben las herramientas: la raiz de la caja. */
  raiz: string;
  /** Lo que `correr` lanza sin preguntar: la lista blanca, en su orden. */
  programas: string[];
  /** Lo aprobado para siempre en ESTA carpeta (`permisos.json`): tampoco se pregunta. */
  aprobados: string[];
  /** Si `node` corre con `--permission` (Node 22.13+): sin eso no hay caja, y no se dice que la hay. */
  nodeEncerrado: boolean;
  /** null si cada turno que toque algo deja un punto de retorno; si no, por que no. */
  deshacer: string | null;
  /** El `deny` de su `escuadron.json`: lo unico que obedece de ese archivo. */
  prohibe: string[];
  /** Comando de verificacion declarado en `escuadron.json` (`"verificar"`), si existe. */
  verificar?: string;
  /**
   * Quien manda en esta conversacion, si no es la caja de escuadron: con
   * `"claude"`, la lleva Claude Code con sus propios permisos (plan del 16-11), y
   * la ventana no dice nada de la caja (`inicio.ts`).
   */
  motor?: "claude";
}

/**
 * Se eligio otro modelo en una ventana: todas lo pintan. No va al registro que
 * se repite a quien se conecta tarde, porque eso ya lo dice su `Saludo`.
 */
export interface CambioDeModelo {
  tipo: "modelo";
  modelo: string;
}

/**
 * Se eligio el otro modo (Auto / Plan) en una ventana: todas lo pintan. Como
 * `CambioDeModelo`, no va al registro: el `Saludo` ya lo dice.
 */
export interface CambioDeModo {
  tipo: "modo";
  soloPlan: boolean;
}

/**
 * El aspecto de la ventana (usuario, 03-11-2026): el de escuadron, con la
 * imagen, u oscuro; y desde el 16-11, espejo: el oscuro con el vidrio de los
 * selectores en las piezas del hilo. La lista de verdad es `TEMAS`, en
 * `ventana/aspecto.ts`: la ventana solo importa tipos de aqui.
 */
export type Tema = "escuadron" | "oscuro" | "espejo";

/** Se eligio otro tema en una ventana: todas lo pintan. Como `CambioDeModo`, no va al registro. */
export interface CambioDeTema {
  tipo: "tema";
  tema: Tema;
}

/**
 * Lo que va detras de la ventana (usuario, 15-11-2026: «que se pueda elegir la
 * imagen de fondo que se quiera», tambien en el tema oscuro): la ilustracion
 * de escuadron, una imagen de la persona o nada. La lista de verdad es
 * `FONDOS`, en `ventana/aspecto.ts`.
 */
export type Fondo = "liso" | "ilustracion" | "imagen";

/**
 * Como se pone la imagen de la persona (usuario, 16-11-2026: «como que no
 * completa»): llenando la ventana, que recorta lo que no cabe, o completa. La
 * lista de verdad es `ENCUADRES`, en `ventana/aspecto.ts`.
 */
export type Encuadre = "llenar" | "completa";

export interface EstadoDelFondo {
  /** El de cada tema: cada uno recuerda el suyo, y cambiar de tema cambia de fondo. */
  fondos: Record<Tema, Fondo>;
  /** La huella de la imagen de la persona, o null si no hay: cuando cambia, la ventana la pide otra vez. */
  imagen: string | null;
  /** Cuanto se oscurece esa imagen, en % (`OSCURECER`), para que el texto se lea encima. */
  oscurecer: number;
  /** Cuanto MAS se oscurece mientras hay conversacion, en %, con los mismos pasos: 0 es que no cambia. */
  alConversar: number;
  /** Si llena la ventana o se ve completa. */
  encuadre: Encuadre;
}

/** Cambio el fondo de un tema, la imagen o un ajuste suyo: todas lo pintan. Como `CambioDeTema`, no va al registro. */
export interface CambioDeFondo {
  tipo: "fondo";
  fondo: EstadoDelFondo;
}

/**
 * Se le puso nombre a una carpeta, o se le quito (`nombre` null): todas las
 * ventanas lo pintan. Como `CambioDeTema`, no va al registro: el saludo trae el
 * de ahora.
 */
export interface CambioDeNombre {
  tipo: "nombre";
  carpeta: string;
  nombre: string | null;
}

/** Lo que viaja del servidor a la ventana, una linea JSON por evento. */
export type EventoDeVentana =
  | Saludo
  | CambioDeModelo
  | CambioDeModo
  | CambioDeTema
  | CambioDeFondo
  | CambioDeNombre
  | EventoDeSesion;

/** Receptor por defecto: si nadie escucha, los eventos se tiran. */
export const alVacio: AlEvento = () => {};

/**
 * Devuelve el problema, o "" si la interfaz puede pintar esta traza.
 *
 * Es la hermana de `historialRoto`: una vigila lo que se le manda a la API y
 * esta lo que se le manda a la pantalla. Un `resultado` que llega sin su
 * `herramienta` delante deja a la interfaz sin donde pintarlo, y el usuario ve
 * al agente pararse sin motivo.
 */
export function eventosRotos(eventos: Evento[]): string {
  let abierta: string | null = null;
  for (const evento of eventos) {
    if (evento.tipo === "herramienta") {
      abierta = evento.nombre;
      continue;
    }
    if (evento.tipo === "resultado") {
      if (abierta === null) {
        return `un \`resultado\` de ${evento.nombre} sin su \`herramienta\` delante`;
      }
      abierta = null;
    }
  }
  return "";
}

/**
 * Lo mas largo que llega a la fila una `descripcion`: es un titulo, de una linea. Claude
 * Code pide de 5 a 10 palabras en la suya; esto deja el doble antes de cortar.
 */
export const DESCRIPCION_MAX = 100;

/**
 * La `descripcion` de un `herramienta`, de lo que escribio el modelo: en una linea, sin
 * espacios de mas y con tope. Lo que no es texto, o es solo espacio, no se ensena. Aqui y
 * no en una cara porque la escriben dos motores (el de escuadron y el traductor de Claude
 * Code) y el repintado de un hilo, y las tres tienen que decir lo mismo.
 */
export function descripcionDeComando(valor: unknown): string | undefined {
  if (typeof valor !== "string") return undefined;
  const linea = valor.replace(/\s+/g, " ").trim();
  if (!linea) return undefined;
  return linea.length > DESCRIPCION_MAX ? `${linea.slice(0, DESCRIPCION_MAX - 1).trimEnd()}…` : linea;
}
