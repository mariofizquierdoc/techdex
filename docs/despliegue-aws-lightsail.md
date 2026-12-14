# Despliegue en AWS Lightsail

Guía paso a paso para poner techdex en una instancia de **AWS Lightsail** con **Ubuntu**:

- **Acceso:** la aplicación solo es accesible desde la **IP pública de la oficina**.
- **Dominio y HTTPS:** se publica en un subdominio de la empresa con HTTPS gratuito (Let's Encrypt).
- **Respaldos:** automáticos en Amazon S3.

En los ejemplos se usan estos valores. Reemplácelos por los suyos:

| Valor | Ejemplo |
|---|---|
| Dominio de techdex | `techdex.medec.ec` |
| IP pública de la oficina | `203.0.113.10` |
| Región de AWS | `us-east-1` (N. Virginia) |
| Bucket de respaldos | `medec-techdex-respaldos` |

Tiempo estimado: 1 a 2 horas la primera vez.

---

## 0. Arquitectura y costos

```
Oficina (203.0.113.10) ──HTTPS 443──▶ Lightsail: Ubuntu 24.04
                                       ├─ Caddy (HTTPS, certificado automático, filtro de IP)
                                       │    └─▶ techdex en 127.0.0.1:3000 (Node.js, systemd)
                                       ├─ /var/lib/techdex/data/prod.db     (SQLite)
                                       └─ /var/lib/techdex/storage/         (actas firmadas, membrete)
                                                 │
                                                 └─ respaldo diario ──▶ Amazon S3
```

- **Instancia:** Lightsail Linux con **2 GB de RAM**, unos US$12/mes (confirme el precio en la consola). Con 1 GB, la compilación de Next.js se queda sin memoria.
- **IP estática:** gratis mientras esté asignada a una instancia.
- **Snapshots automáticos de Lightsail:** se cobran por GB almacenado, unos pocos dólares al mes.
- **S3:** centavos al mes con el volumen de techdex.

**Por qué el puerto 80 queda abierto a todo internet.** Let's Encrypt valida el dominio entrando por el puerto 80, y no hay forma de saber desde qué IP lo hará. En ese puerto Caddy solo responde la validación y redirige a HTTPS. La aplicación solo se sirve por el 443, que está limitado a la IP de la oficina.

---

## 1. Requisitos previos

- [ ] Acceso a la cuenta de AWS con permisos para Lightsail, S3 e IAM.
- [ ] La **IP pública fija** de la oficina. Para verla, abra <https://checkip.amazonaws.com> desde la red de la oficina. Si la IP cambia (contrato sin IP fija), pídala al proveedor de internet; sin ella este esquema deja fuera a la oficina cada vez que cambie.
- [ ] Acceso al DNS del dominio para crear un registro `A`.
- [ ] Si ya usa techdex en el servidor de la intranet: acceso a ese servidor para copiar la base de datos y la carpeta de archivos (paso 9A).

---

## 2. Crear la instancia en Lightsail

1. En la consola de AWS abra **Lightsail** y elija **Create instance**.
2. Configure la instancia:
   - **Región:** la más cercana (para Ecuador, `us-east-1`, N. Virginia).
   - **Platform:** Linux/Unix. **Blueprint:** *OS Only* › **Ubuntu 24.04 LTS**.
   - **SSH key pair:** cree uno nuevo, descárguelo (`techdex-key.pem`) y guárdelo en un lugar seguro. Sin él no podrá entrar por SSH desde su PC.
   - **Automatic snapshots:** actívelos (en el formulario o luego en la pestaña *Snapshots*) a una hora de poca actividad, p. ej. 03:00. Lightsail guarda los últimos 7.
   - **Plan:** 2 GB RAM.
   - **Nombre:** `techdex`.
3. Pulse **Create instance** y espere a que su estado sea *Running*.

### IP estática

1. Abra la pestaña **Networking** de la instancia y elija **Attach static IP**. Llámela `techdex-ip`.
2. Anote la IP; en esta guía es `IP_LIGHTSAIL`.

---

## 3. Firewall de Lightsail

En **Networking › IPv4 Firewall**, deje exactamente estas reglas:

| Application | Protocol | Port | Restrict to IP address |
|---|---|---|---|
| SSH | TCP | 22 | `203.0.113.10` (marque además **Allow Lightsail browser SSH** si quiere usar la terminal del navegador) |
| HTTP | TCP | 80 | Cualquiera (validación de Let's Encrypt y redirección; ver paso 0) |
| HTTPS | TCP | 443 | `203.0.113.10` |

**IPv6:** Lightsail tiene un firewall IPv6 aparte. En **IPv6 Firewall** borre las reglas de SSH y HTTPS, o desactive IPv6 en la instancia. Si no, el 443 quedaría abierto por IPv6.

Si en el futuro cambia la IP de la oficina, actualice aquí las reglas de los puertos 22 y 443, y también el `Caddyfile` (paso 7).

---

## 4. DNS

En el proveedor del dominio cree un registro:

| Tipo | Nombre | Valor | TTL |
|---|---|---|---|
| A | `techdex` | `IP_LIGHTSAIL` | 300 |

Para comprobarlo, `nslookup techdex.medec.ec` debe devolver `IP_LIGHTSAIL`. Puede tardar unos minutos.

---

## 5. Preparar el servidor

Conéctese por SSH desde la oficina. Si su PC tiene Windows 10/11, el comando funciona en PowerShell:

```bash
ssh -i techdex-key.pem ubuntu@IP_LIGHTSAIL
```

Todos los comandos siguientes se ejecutan en el servidor.

### 5.1 Sistema, zona horaria y memoria de intercambio

```bash
sudo apt update && sudo apt full-upgrade -y
sudo timedatectl set-timezone America/Guayaquil

# 2 GB de swap: la compilación de Next.js necesita más memoria de la que hay libre.
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

La zona horaria importa: techdex guarda y muestra las fechas en la hora local del servidor.

Ubuntu instala las actualizaciones de seguridad solo (`unattended-upgrades`). Para confirmarlo, `systemctl status unattended-upgrades` debe decir *active*.

### 5.2 Node.js, git, SQLite y la CLI de AWS

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs git sqlite3
sudo snap install aws-cli --classic
node -v    # v24.x
```

### 5.3 Usuario y carpetas

techdex corre con un usuario propio sin privilegios. Su código y sus datos van en carpetas separadas:

```bash
sudo useradd --system --create-home --home-dir /var/lib/techdex --shell /usr/sbin/nologin techdex
sudo mkdir -p /var/lib/techdex/data /var/lib/techdex/storage /opt/techdex
sudo chown -R techdex:techdex /var/lib/techdex /opt/techdex
sudo chmod 750 /var/lib/techdex
```

| Ruta | Contenido |
|---|---|
| `/opt/techdex` | Código de la aplicación (se reemplaza en cada actualización) |
| `/var/lib/techdex/data/prod.db` | Base de datos SQLite |
| `/var/lib/techdex/storage/` | Actas firmadas y membrete |

---

## 6. Instalar techdex

### 6.1 Código

```bash
sudo -u techdex git clone https://github.com/mariofizquierdoc/techdex.git /opt/techdex
```

### 6.2 Configuración (`.env`)

Genere un secreto para las sesiones:

```bash
openssl rand -base64 32
```

Cree el archivo con `sudo -u techdex nano /opt/techdex/.env`:

```bash
DATABASE_URL="file:/var/lib/techdex/data/prod.db"
STORAGE_DIR="/var/lib/techdex/storage"

AUTH_SECRET="(pegue aquí el valor de openssl)"
AUTH_URL="https://techdex.medec.ec"
AUTH_TRUST_HOST=true

# Cuentas iniciales que crea el seed. Use contraseñas fuertes y cámbielas luego en Usuarios.
SEED_ADMIN_EMAIL="sistemas@medec.ec"
SEED_ADMIN_PASSWORD="(contraseña fuerte)"
SEED_VIEWER_EMAIL="talentohumano@medec.ec"
SEED_VIEWER_PASSWORD="(contraseña fuerte)"
# Sin personas ni equipos de ejemplo.
SEED_SAMPLE_DATA="false"
```

Proteja el archivo:

```bash
sudo chmod 600 /opt/techdex/.env
```

### 6.3 Dependencias, base de datos y compilación

Si va a **traer los datos del servidor actual**, haga primero el paso 9A y continúe aquí después. Si es una **instalación nueva**, siga directamente.

```bash
cd /opt/techdex
sudo -u techdex npm ci
sudo -u techdex npx prisma migrate deploy
sudo -u techdex npm run db:seed        # solo la primera vez en una instalación nueva
sudo -u techdex npm run build
```

`migrate deploy` crea la base vacía o actualiza una existente. Nunca use `migrate dev` ni `migrate reset` en el servidor.

### 6.4 Servicio systemd

Cree `/etc/systemd/system/techdex.service` con `sudo nano`:

```ini
[Unit]
Description=techdex
After=network.target

[Service]
Type=simple
User=techdex
Group=techdex
WorkingDirectory=/opt/techdex
Environment=NODE_ENV=production
Environment=TZ=America/Guayaquil
# Solo escucha en el propio servidor; Caddy es la única entrada desde fuera.
ExecStart=/usr/bin/node node_modules/next/dist/bin/next start -p 3000 -H 127.0.0.1
Restart=always
RestartSec=5

# Endurecimiento: el servicio solo puede escribir en sus datos y en la caché de Next.js.
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/techdex /opt/techdex/.next

[Install]
WantedBy=multi-user.target
```

Active el servicio y compruebe que responde:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now techdex
systemctl status techdex                  # debe decir active (running)
curl -sI http://127.0.0.1:3000/login | head -1   # HTTP/1.1 200 OK
```

---

## 7. HTTPS con Caddy

Caddy obtiene y renueva el certificado de Let's Encrypt automáticamente. Es a la vez el proxy inverso hacia techdex, el filtro de IP y la redirección a HTTPS, todo en un `Caddyfile` de pocas líneas; con nginx y Certbot serían dos programas, más configuración y un temporizador de renovación que vigilar. Instálelo:

```bash
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy
```

Reemplace el contenido de `/etc/caddy/Caddyfile`:

```caddyfile
techdex.medec.ec {
	# Segunda barrera además del firewall de Lightsail: solo la oficina.
	@fuera not remote_ip 203.0.113.10
	respond @fuera "Acceso no permitido" 403

	encode gzip
	header Strict-Transport-Security "max-age=31536000"
	# Actas firmadas de hasta 10 MB, más el formulario.
	request_body {
		max_size 13MB
	}
	reverse_proxy 127.0.0.1:3000
}
```

Valide la configuración y recargue Caddy:

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Obtener el certificado tarda unos segundos. Espere un momento y revise:

```bash
journalctl -u caddy --since "5 min ago" --no-pager | grep -iE "obtained|error|challenge"
```

Debe aparecer `certificate obtained successfully`. Si solo ve `obtaining certificate`, espere y repita. La primera vez también aparece `creating new account ... no such file or directory`: es normal, Caddy crea su cuenta de Let's Encrypt.

Si el certificado no se obtiene, revise que el DNS ya resuelva (paso 4) y que el puerto 80 esté abierto a todos (paso 3). La advertencia `Caddyfile input is not formatted` es solo de espacios; se quita con `sudo caddy fmt --overwrite /etc/caddy/Caddyfile`.

**Si la página muestra "Acceso no permitido"**, el HTTPS funciona, pero la IP desde la que llega la visita no es la del `Caddyfile`. Para ver qué IP recibe Caddy, cambie temporalmente la línea `respond` por `respond @fuera "Acceso no permitido: {remote_host}" 403`, recargue Caddy y abra la página:

- Una IPv4: póngala en `remote_ip` (y en el firewall del paso 3), si de verdad es la de la oficina.
- Una IPv6 (con `:`): la visita entra por IPv6. Borre la regla HTTPS del firewall IPv6 (paso 3) o desactive IPv6 en la instancia, y quite el registro AAAA del dominio si existe.

Luego deje la línea `respond` como estaba y recargue Caddy.

---

## 8. Primera prueba

Desde la oficina:

1. Abra `https://techdex.medec.ec`. Debe cargar con candado y mostrar el inicio de sesión.
2. Inicie sesión con la cuenta de administrador del `.env`.
3. Configure:
   - **Configuración › Empresa:** datos y membrete.
   - **Usuarios:** su cargo.
4. Genere un acta de prueba, descárguela, suba una copia "firmada" y ábrala.

Desde un celular **sin** el Wi-Fi de la oficina, la página no debe cargar.

En el servidor, compruebe:

```bash
ls -R /var/lib/techdex/storage | head      # aparecen company/ y actas/
journalctl -u techdex -n 50 --no-pager     # sin errores
```

Cuando todo funcione, **cambie las contraseñas** de las cuentas iniciales desde **Usuarios**, o cree cuentas personales y elimine las genéricas.

---

## 9. Datos

Elija **una** de las dos opciones, 9A o 9B. La 9C sirve para rehacer una base recién creada.

### 9A. Trasladar los datos del servidor actual (Windows, intranet)

Haga esto **antes** del paso 6.3. La base y las rutas de los archivos son portables: la base guarda las rutas relativas a `STORAGE_DIR`.

1. **En el servidor Windows**, detenga techdex para que nadie escriba durante la copia:

   ```powershell
   nssm stop techdex
   ```

2. Ubique los dos elementos a copiar. Sus rutas están en el `.env` de ese servidor:
   - `prisma\prod.db`
   - la carpeta de `STORAGE_DIR` (`storage\` si no se cambió)

3. Desde ese servidor (o un PC de la oficina con los archivos), súbalos a la instancia:

   ```powershell
   scp -i techdex-key.pem C:\ruta\techdex\prisma\prod.db ubuntu@IP_LIGHTSAIL:/tmp/prod.db
   scp -i techdex-key.pem -r C:\ruta\techdex\storage ubuntu@IP_LIGHTSAIL:/tmp/storage
   ```

4. **En Lightsail**, colóquelos en su sitio:

   ```bash
   sudo mv /tmp/prod.db /var/lib/techdex/data/prod.db
   sudo cp -r /tmp/storage/. /var/lib/techdex/storage/
   sudo rm -rf /tmp/storage
   sudo chown -R techdex:techdex /var/lib/techdex
   ```

5. Siga con el paso 6.3, **sin** `npm run db:seed`. `migrate deploy` aplicará las migraciones que le falten a la base copiada.
6. Tras comprobar el paso 8, avise a los usuarios de la nueva dirección. Deje el servidor viejo detenido (sin borrarlo) un par de semanas como respaldo.

Las sesiones abiertas en el servidor viejo no sirven en el nuevo, porque el `AUTH_SECRET` es otro. Cada usuario simplemente vuelve a iniciar sesión.

### 9B. Instalación nueva: cargar el inventario desde las hojas de cálculo

Con `SEED_SAMPLE_DATA="false"`, el seed del paso 6.3 crea solo las cuentas, las categorías, las sucursales, las ubicaciones y los departamentos. El inventario se carga con el importador del README (*Importar las hojas de cálculo*): se extrae y se revisa **en su PC**, y al servidor solo sube el libro revisado, que se carga **en el servidor**. Así se conservan las cuentas de producción, y las hojas de cálculo con datos personales nunca pasan por git.

#### En su PC

1. Prepare la **lista de personas** de todas las sucursales, con las columnas Nombre, Correo, Departamento, Cargo y Sucursal. El correo es obligatorio y debe ser el completo (`usuario@dominio`).
2. Extraiga el libro de revisión, en la carpeta del proyecto:

   ```powershell
   npm run import:extract -- --inventory "C:\ruta\INVENTARIO SISTEMAS.xlsx" --lines "C:\ruta\Lineas, planes y convencional.xlsx" --people "C:\ruta\personas.xlsx" --force
   ```

3. Lea `import\report.md` y edite `import\review.xlsx` como explica el README: cada responsable necesita una correspondencia en la hoja *Responsables*, y los duplicados se resuelven con *Unir a* u *Omitir*.
4. Pruebe la carga contra una base local **igual a la de producción** (vacía, sin datos de ejemplo). No use `dev.db`, que tiene equipos de ejemplo y la carga la rechazaría:

   ```powershell
   $env:DATABASE_URL = "file:./import-check.db"; $env:SEED_SAMPLE_DATA = "false"
   npx prisma migrate deploy
   npm run db:seed
   npm run import:load -- --dry-run
   ```

   Corrija el libro y repita `npm run import:load -- --dry-run` hasta que no haya problemas. Al terminar, cierre PowerShell (o quite las variables con `Remove-Item Env:DATABASE_URL, Env:SEED_SAMPLE_DATA`) y borre la base de prueba: `Remove-Item prisma\import-check.db*`.

#### Subir el libro al servidor

1. En la consola de Lightsail, abra la instancia y pulse **Connect using SSH** (la regla del puerto 22 debe tener **Allow Lightsail browser SSH**, paso 3).
2. En la terminal del navegador, use el botón de **subir archivo** y elija `import\review.xlsx`. Queda en `/home/ubuntu`. (Con `scp -i techdex-key.pem import\review.xlsx ubuntu@IP_LIGHTSAIL:~/` desde la oficina se llega al mismo punto.)
3. Muévalo a una carpeta que pueda leer el usuario `techdex` (la carpeta personal de `ubuntu` no se puede leer):

   ```bash
   sudo install -d -o techdex -g techdex -m 700 /var/lib/techdex/import
   sudo install -o techdex -g techdex -m 600 ~/review.xlsx /var/lib/techdex/import/review.xlsx && rm ~/review.xlsx
   ```

#### Cargar en el servidor

```bash
cd /opt/techdex
# 1. Simulacro: carga en una copia desechable y muestra lo que haría
sudo -u techdex npm run import:load -- --file /var/lib/techdex/import/review.xlsx --dry-run

# 2. Carga real, con la aplicación detenida
sudo systemctl stop techdex
sudo -u techdex npm run import:load -- --file /var/lib/techdex/import/review.xlsx
sudo systemctl start techdex
```

Los cambios del importador quedan a nombre del primer administrador (la cuenta de `SEED_ADMIN_EMAIL`); para otro, añada `--user <correo>`. Antes de cargar, el importador escribe un respaldo junto a la base y muestra su ruta (`Respaldo: …-before-import.db.bak`).

Si la carga se detiene a medias, restaure ese respaldo antes de reintentar:

```bash
sudo systemctl stop techdex
sudo -u techdex cp /var/lib/techdex/data/<respaldo>-before-import.db.bak /var/lib/techdex/data/prod.db
sudo systemctl start techdex
```

#### Comprobar y limpiar

1. Abra techdex: deben aparecer los equipos, en **Servicios** las líneas y planes, y en el historial de un equipo el evento de importación.
2. Borre el libro del servidor, y el respaldo previo a la importación cuando ya no lo necesite:

   ```bash
   sudo rm -r /var/lib/techdex/import
   sudo rm /var/lib/techdex/data/*-before-import.db.bak
   ```

3. En su PC, borre la carpeta `import\` o guárdela en un lugar privado: tiene datos personales.

### 9C. Empezar de cero con la base

Úselo solo mientras la base **no tenga datos reales**, por ejemplo si el seed se ejecutó con valores equivocados en el `.env`. Volver a ejecutar el seed no lo corrige: las cuentas que ya existen conservan su contraseña, un correo distinto crea una cuenta más y los datos de ejemplo no se borran.

`/var/lib/techdex` solo es accesible para el usuario `techdex`, por eso todos los comandos se ejecutan con `sudo -u techdex`:

```bash
sudo systemctl stop techdex

# Aparte la base actual en lugar de borrarla
sudo -u techdex mkdir -p /var/lib/techdex/data/old
sudo -u techdex sh -c 'mv /var/lib/techdex/data/prod.db* /var/lib/techdex/data/old/'

# Corrija el .env (SEED_* y SEED_SAMPLE_DATA="false") y cree la base de nuevo
sudo -u techdex nano /opt/techdex/.env
cd /opt/techdex
sudo -u techdex npx prisma migrate deploy
sudo -u techdex npm run db:seed

sudo systemctl start techdex
```

No hace falta compilar de nuevo. Cuando haya comprobado el inicio de sesión, borre la copia: `sudo -u techdex rm -r /var/lib/techdex/data/old`.

---

## 10. Respaldos automáticos en S3

Los snapshots de Lightsail (paso 2) copian el disco entero una vez al día. Además, conviene una copia de los datos **fuera de la instancia**, que sobreviva si la instancia se borra, con historial de 90 días.

### 10.1 Bucket

1. En la consola de **S3**, elija **Create bucket**, con nombre `medec-techdex-respaldos` y la misma región que la instancia.
   - Deje **Block all public access** activado.
   - Active **Bucket Versioning**.
   - Deje el cifrado predeterminado (SSE-S3).
2. En la pestaña **Management**, cree dos **Lifecycle rules**:
   - `db-90-dias`, limitada al prefijo `db/`: *Expire current versions of objects* después de **90 días**. Las copias diarias de la base se guardan 90 días.
   - `versiones-90-dias`, para todo el bucket: *Permanently delete noncurrent versions of objects* después de **90 días**. Los archivos reemplazados se guardan 90 días.

### 10.2 Usuario de IAM con permiso mínimo

1. En **IAM › Users** cree el usuario `techdex-respaldos`, sin acceso a la consola.
2. Asígnele esta política en línea. Solo puede listar y subir, no borrar:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::medec-techdex-respaldos" },
       { "Effect": "Allow", "Action": "s3:PutObject", "Resource": "arn:aws:s3:::medec-techdex-respaldos/*" }
     ]
   }
   ```

3. En **Security credentials › Create access key** (caso de uso *Application running outside AWS*), copie la clave y el secreto.

### 10.3 Credenciales, script y temporizador

En el servidor, guarde las credenciales en un archivo protegido:

```bash
sudo mkdir -p /etc/techdex
sudo tee /etc/techdex/respaldo.env > /dev/null <<'EOF'
AWS_ACCESS_KEY_ID=(clave)
AWS_SECRET_ACCESS_KEY=(secreto)
AWS_DEFAULT_REGION=us-east-1
BUCKET=medec-techdex-respaldos
EOF
sudo chown root:techdex /etc/techdex/respaldo.env
sudo chmod 640 /etc/techdex/respaldo.env
```

Cree el script `/usr/local/bin/techdex-respaldo`:

```bash
sudo tee /usr/local/bin/techdex-respaldo > /dev/null <<'EOF'
#!/bin/bash
# Copia consistente de la base (con la aplicación en marcha) y sincronización de los archivos subidos.
set -euo pipefail
STAMP=$(date +%Y-%m-%d_%H%M)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
sqlite3 /var/lib/techdex/data/prod.db ".backup '$TMP/prod.db'"
gzip "$TMP/prod.db"
aws s3 cp "$TMP/prod.db.gz" "s3://$BUCKET/db/prod-$STAMP.db.gz" --only-show-errors
# Incremental: solo sube lo nuevo; el versionado del bucket guarda lo reemplazado.
aws s3 sync /var/lib/techdex/storage "s3://$BUCKET/storage/" --only-show-errors
echo "Respaldo $STAMP completo"
EOF
sudo chmod 755 /usr/local/bin/techdex-respaldo
```

Cree el servicio `/etc/systemd/system/techdex-respaldo.service`:

```ini
[Unit]
Description=Respaldo de techdex en S3

[Service]
Type=oneshot
User=techdex
EnvironmentFile=/etc/techdex/respaldo.env
ExecStart=/usr/local/bin/techdex-respaldo
```

Y su temporizador, `/etc/systemd/system/techdex-respaldo.timer`:

```ini
[Unit]
Description=Respaldo diario de techdex

[Timer]
OnCalendar=*-*-* 02:00:00
Persistent=true

[Install]
WantedBy=timers.target
```

Active el temporizador y pruébelo una vez a mano:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now techdex-respaldo.timer
sudo systemctl start techdex-respaldo.service      # prueba manual
journalctl -u techdex-respaldo -n 20 --no-pager    # "Respaldo ... completo"
systemctl list-timers techdex-respaldo.timer       # próxima ejecución
```

En S3 deben aparecer `db/prod-AAAA-MM-DD_HHMM.db.gz` y la carpeta `storage/`.

### 10.4 Restaurar

Pruébelo al menos una vez, en una instancia de prueba o en su PC, **antes** de necesitarlo.

```bash
# Con credenciales de administrador de AWS (el usuario techdex-respaldos no puede descargar):
aws s3 cp s3://medec-techdex-respaldos/db/prod-2027-01-15_0200.db.gz .
aws s3 sync s3://medec-techdex-respaldos/storage/ ./storage/
gunzip prod-2027-01-15_0200.db.gz

sudo systemctl stop techdex
sudo cp prod-2027-01-15_0200.db /var/lib/techdex/data/prod.db
sudo cp -r ./storage/. /var/lib/techdex/storage/
sudo chown -R techdex:techdex /var/lib/techdex
sudo systemctl start techdex
```

Si se perdió la instancia completa, la forma más rápida es otra: en Lightsail, **Snapshots › Create new instance** desde el último snapshot automático. Luego reasigne la IP estática.

---

## 11. Actualizar techdex

Cada vez que se fusione un cambio en `main`:

```bash
cd /opt/techdex
sudo systemctl start techdex-respaldo.service     # respaldo antes de migrar
sudo -u techdex git pull
sudo -u techdex npm ci
sudo -u techdex npx prisma migrate deploy
sudo -u techdex npm run build
sudo systemctl restart techdex
journalctl -u techdex -n 30 --no-pager
```

La aplicación no está disponible durante el `restart`: unos segundos. La compilación tarda unos minutos, y mientras tanto la versión anterior sigue funcionando. Si algo falla tras actualizar:

1. Vuelva al commit anterior con `sudo -u techdex git checkout <commit>`.
2. Repita `npm ci`, `npm run build` y `restart`.
3. Si la migración ya cambió la base, restaure el respaldo del paso anterior (10.4).

---

## 12. Operación diaria

| Tarea | Comando o lugar |
|---|---|
| ¿Está funcionando? | `systemctl status techdex caddy` |
| Registros de la aplicación | `journalctl -u techdex -f` |
| Registros de HTTPS | `journalctl -u caddy -f` |
| Reiniciar | `sudo systemctl restart techdex` |
| Espacio en disco | `df -h /` y `du -sh /var/lib/techdex/*` |
| Último respaldo | `journalctl -u techdex-respaldo -n 5` |
| Cambió la IP de la oficina | Firewall de Lightsail (paso 3) y `Caddyfile` (paso 7), luego `sudo systemctl reload caddy` |
| La página dice "Acceso no permitido" | La IP de la visita no es la del `Caddyfile`; ver el final del paso 7 |
| Alertas | Lightsail › pestaña **Metrics**: cree alarmas de *CPU utilization* y *Status check failures* con aviso por correo |

El certificado HTTPS se renueva solo. Si deja de renovarse, casi siempre es porque se cerró el puerto 80 (paso 3).
