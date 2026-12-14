# techdex
Inventario de los equipos tecnológicos de la empresa.

Registra cada equipo: quién lo tiene, su cargo y ubicación, la condición del equipo y un historial con fechas de
todo lo que le pasó (compra, asignación, devolución, reparaciones, notas).

## Tecnologías
Next.js 15 (App Router, Server Actions) · TypeScript · Prisma 6 + SQLite · Auth.js v5 · Tailwind + shadcn/ui · Vitest

La interfaz está en español. Los valores internos de la base de datos (`IN_USE`, `MOBILE_LINE`…), el código y las
rutas de las URL (`/items`, `/people`) siguen en inglés.

## Primeros pasos
```bash
npm install
cp .env.example .env          # luego defina AUTH_SECRET (npx auth secret) y las contraseñas del seed
npm run db:migrate            # crea prisma/dev.db
npm run db:seed               # cuentas de administrador y lector, categorías, datos de ejemplo
npm run dev                   # http://localhost:3000
```
Cuentas que crea el seed (cámbielas en `.env` antes de ejecutarlo, o restablezca sus contraseñas en **Usuarios**):

| Rol           | Correo               | Contraseña   |
|---------------|----------------------|--------------|
| Administrador | `admin@example.com`  | `admin1234`  |
| Lector        | `viewer@example.com` | `viewer1234` |

## Roles
- **Administrador**: crea, edita y elimina equipos; asigna, recibe devoluciones, registra reparaciones; gestiona
  personas, categorías y usuarios.
- **Lector**: solo lectura de todo, excepto las páginas de configuración.

Los permisos se validan en cada server action (`requireAdmin()` en `src/lib/authz.ts`), no solo se ocultan en la
interfaz.

## Modelo de datos
- **Sucursal** (Guayaquil, Quito, Cuenca, Manta, Machala) y **Departamento**: listas que se gestionan en
  **Configuración**.
- **Persona**: alguien que puede tener equipos o servicios a cargo (nombre, correo, cédula o pasaporte, departamento,
  sucursal, cargo actual, activa). Desactive a quienes dejan la empresa; su historial se conserva.
- **Ubicación**: un lugar dentro de una sucursal (oficina, piso, bodega), mostrado como "Sucursal › Ubicación".
- **Categoría**: con un prefijo de código (`LT`, `DT`, `MN`…). Un código vacío se genera como `LT-0001`,
  `LT-0002`…
- **Equipo**: código, n.º de serie, categoría, marca/modelo, descripción, especificaciones libres (CPU, RAM, ID de
  AnyDesk…), precio, fecha de compra, n.º de factura/OC, fin de garantía, condición, propiedad (Propio, Arrendado,
  Tercerizado) con un contrato de arriendo opcional, estado (En uso, En bodega, En reparación, Dado de baja) y
  ubicación actual. Un monitor o UPS puede **vincularse** a un PC (un solo nivel); desde entonces lo acompaña
  cuando se asigna, devuelve, mueve o da de baja.
- **Asignación**: una fila por periodo de tenencia: el equipo, la persona *o departamento* que lo tiene, el cargo y
  la ubicación al entregarlo, y las fechas de inicio y fin. La fila abierta (sin fecha de fin) es el responsable
  actual.
- **Evento del equipo** (`ItemEvent`): el historial del equipo. Cada evento tiene la fecha real en que ocurrió,
  notas, la asignación a la que pertenece, la ubicación posterior, el costo en las reparaciones y el estado
  anterior y nuevo solo cuando el estado cambió. Los equipos con historial no se pueden eliminar; se dan de baja.
- **Proveedor** y **Servicio**: líneas telefónicas, contratos PBX y de arriendo de impresoras, enlaces de internet,
  licencias, dominios, certificados SSL y hosting, con responsable (persona o departamento), sucursal, precio por
  periodo de facturación, fecha de renovación y estado (Activo, Por reponer, Por dar de baja, Cancelado). Un
  contrato agrupa sus líneas y los equipos arrendados.
- **Evento del servicio** (`ServiceEvent`): el historial del servicio (creación o importación, responsable, precio,
  renovación, estado, notas).

- **Acta** (`Acta`, `ActaItem`): acta de entrega (`EQ-2026-0001`) o de devolución (`DV-2026-0001`) de una asignación
  a una persona: el equipo principal y sus equipos vinculados. Guarda una copia fija de todo lo que se imprime y,
  si se subió, la ruta de la copia firmada.
- **Empresa** (`CompanySettings`): razón social, RUC, dirección, ciudad, contacto de soporte y membrete de las actas.

Todo cambio de estado, responsable, ubicación o condición pasa por `src/lib/inventory.ts` (equipos) y
`src/lib/services.ts` (servicios), que registran el evento y actualizan el registro en una sola transacción.

## Actas de entrega y devolución
1. **Configurar** (una vez, como administrador): complete **Configuración › Empresa** (razón social, RUC, contacto)
   y suba el membrete: una imagen A4 vertical se imprime detrás de cada página (como el formato de Word); cualquier
   otra imagen, como un logotipo, se imprime en el encabezado con sus proporciones. En **Usuarios**, defina el
   cargo de cada administrador; se imprime como quien entrega o recibe. Registre la cédula de cada persona en
   **Personas** (si falta, el acta deja una línea para escribirla a mano).
2. **Entrega**: en la ficha del equipo, **Asignación actual › Generar acta de entrega**. Un formulario, ya lleno con
   los datos del equipo y sus vinculados, pide el estado y los accesorios de cada uno, la modalidad de trabajo y las
   observaciones. Al guardar se descarga el PDF para imprimir y firmar.
3. **Firmada**: **Subir acta firmada** (PDF, JPG o PNG, hasta 10 MB). Desde entonces se puede **ver** y
   **descargar** la copia firmada, y el acta ya no se puede regenerar (para corregirla, quite primero la copia).
4. **Devolución**: después de **Devolver** el equipo, la tarjeta **Actas** ofrece **Generar acta de devolución**, con
   el mismo ciclo de descarga y copia firmada.

Las actas solo se generan para asignaciones a personas, desde el equipo principal (un monitor vinculado aparece en
el acta de su PC). Todos los usuarios, incluidos los lectores (p. ej. Talento Humano), ven y descargan las actas en
**Actas**, en la ficha del equipo y en la de la persona; solo los administradores las generan y suben. El texto legal
del acta está en `src/lib/acta-text.ts`.

## Comandos
| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build && npm start` | Compilación y servidor de producción |
| `npm test` | Pruebas (usan una base desechable, `prisma/test.db`) |
| `npm run lint` | ESLint |
| `npm run db:migrate` | Aplica o crea migraciones |
| `npm run db:seed` | Crea cuentas, categorías y datos de ejemplo (los equipos de ejemplo solo en una base vacía) |
| `npm run db:studio` | Explora la base de datos con Prisma Studio |
| `npm run import:extract` | Lee las hojas de cálculo del inventario y genera un libro de revisión (ver abajo) |
| `npm run import:load` | Carga el libro revisado (primero con `--dry-run`) |

El seed busca las categorías por su prefijo: en una base que ya tiene categorías (por ejemplo, con los nombres
anteriores en inglés) conserva esos nombres y no crea duplicados.

## Importar las hojas de cálculo
Una importación única de `INVENTARIO SISTEMAS.xlsx` y `Lineas, planes y convencional.xlsx`, en tres pasos:

1. **Extraer**: escribe `import/review.xlsx` e `import/report.md`. No toca la base de datos.
   ```
   npm run import:extract -- --inventory "<INVENTARIO SISTEMAS.xlsx>" --lines "<Lineas, planes y convencional.xlsx>" --people "<personas.csv|xlsx>"
   ```
   La lista de personas necesita las columnas Nombre, Correo, Departamento, Cargo y Sucursal (también sirven los
   encabezados en inglés Name, Email, Department, Job title y Branch). El correo es obligatorio.
2. **Revisar**: lea `report.md` (duplicados, responsables sin correspondencia) y luego edite el libro; la hoja
   *Instrucciones* explica cada columna. Cada responsable necesita una correspondencia en la hoja *Responsables*
   (`persona:<correo>`, `departamento:<nombre>` o `bodega`), y los duplicados se resuelven con *Unir a* u
   *Omitir*.
3. **Cargar**: `npm run import:load -- --dry-run` lo revisa todo y carga en una copia desechable de la base de
   datos, y luego muestra lo que se crearía. Repita hasta que no haya problemas y entonces ejecute
   `npm run import:load` (antes se escribe un respaldo de la base junto a ella). La carga rechaza una base que ya
   tiene equipos o servicios, salvo que se use `--allow-nonempty`.

Para cargar en producción (extraer y revisar en su PC, subir solo el libro revisado y cargarlo en el servidor),
siga el paso 9B de la [guía de despliegue en AWS Lightsail](docs/despliegue-aws-lightsail.md).

Un libro extraído antes del cambio a español (hojas *Items*, *Services*, *Holders*…; valores como `person:`,
`storage`, `Owned`, `yes` y categorías en inglés) se sigue cargando sin cambios.

**Privacidad.** La carpeta `import/` contiene datos personales y git la ignora. El importador lee solo las
columnas que necesita. En los bloques de computadoras nunca lee las columnas E–J ni L–P (IP, Office, correo,
antivirus, licencias y claves de activación). Toda celda que parezca una contraseña, clave, usuario o dirección
IP se descarta y solo se cuenta. techdex nunca guarda contraseñas.

## Despliegue (intranet en Windows Server)
Para AWS Lightsail (Ubuntu, HTTPS y acceso solo desde la oficina, respaldos en S3), siga
[docs/despliegue-aws-lightsail.md](docs/despliegue-aws-lightsail.md).

1. Instale Node.js LTS y [NSSM](https://nssm.cc).
2. En la carpeta del proyecto: `npm ci`, cree `.env` (defina `DATABASE_URL="file:./prod.db"`, un `AUTH_SECRET`
   nuevo, `AUTH_TRUST_HOST=true`, `AUTH_URL`, contraseñas fuertes para el seed y `STORAGE_DIR` con una ruta
   absoluta fuera de la carpeta de la aplicación, p. ej. `D:\techdex-data\storage`, donde la cuenta del servicio
   pueda escribir), y luego
   `npx prisma migrate deploy`, `npm run db:seed` (solo la primera vez; con `SEED_SAMPLE_DATA="false"` en `.env` no crea datos de ejemplo), `npm run build`.
3. Ejecútelo como servicio: `nssm install techdex "C:\Program Files\nodejs\npm.cmd" "start -- -p 3000"`,
   defina su `AppDirectory` como la carpeta del proyecto y luego `nssm start techdex`.
4. Publíquelo: abra el puerto TCP 3000 en el Firewall de Windows o, mejor, ponga IIS con URL Rewrite + ARR delante
   como proxy inverso, con un certificado HTTPS de su CA interna.

Para actualizar: `git pull`, `npm ci`, `npx prisma migrate deploy`, `npm run build`, `nssm restart techdex`.
En los servidores use `migrate deploy`, nunca `migrate dev` ni `migrate reset`.

## Respaldos
Los datos están en un archivo SQLite (`prisma/dev.db` en local, `prisma/prod.db` en el servidor) y los archivos
subidos (actas firmadas y membrete) en la carpeta `STORAGE_DIR` (`./storage` por defecto). Respalde **ambos**:
copie el archivo de la base con la aplicación detenida, o use `sqlite3 prod.db ".backup backup.db"` mientras está
en marcha, y copie la carpeta completa. Ambas contienen datos personales; git las ignora.
