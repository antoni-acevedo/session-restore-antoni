# Restaurar ventanas y escritorios

Extensión para Cinnamon 6.8 que intenta reconstruir la distribución de ventanas
tras cerrar sesión o reiniciar el equipo. Se ha probado en una sesión X11; la
restauración después de un reinicio completo todavía no se ha verificado.

## Instalación

Desde el directorio de esta extensión:

```sh
mkdir -p ~/.local/share/cinnamon/extensions
ln -s "$(pwd)" ~/.local/share/cinnamon/extensions/session-restore@antoni
```

Activa **Restaurar ventanas y escritorios** en *Configuración del sistema →
Extensiones* de Cinnamon. Si el enlace ya existe, no vuelvas a crearlo.

## Funcionamiento

- Guarda automáticamente cada dos segundos las ventanas normales, su
  aplicación, título y escritorio; también el número de escritorios, el
  escritorio activo y qué ventanas aparecen en todos ellos.
- Al cerrar la sesión, guarda el estado antes de que se cierren las aplicaciones.
- Al iniciar otra sesión, recoloca las ventanas que reaparezcan. Tras 18 segundos
  intenta abrir las que falten desde sus lanzadores de aplicaciones. La
  restauración termina a los 60 segundos y se vuelve a guardar el estado actual.
- El archivo está en
  `~/.local/state/cinnamon-window-session/windows.json` (o bajo
  `$XDG_STATE_HOME` si está definido). Su directorio es privado para el usuario.
  **Los títulos de las ventanas pueden contener datos sensibles**; tenlo en
  cuenta antes de compartir ese archivo.

## Límites

No recupera contenido sin guardar, pestañas ni documentos por sí misma: cada
aplicación decide si restaura su propio estado. Solo puede volver a abrir
aplicaciones con un lanzador reconocido por Cinnamon; algunas aplicaciones de
instancia única no permiten recrear todas sus ventanas. Si una aplicación tarda
más de 18 segundos en iniciarse, puede aparecer una ventana adicional. Tampoco
restaura diálogos ni la posición o el tamaño de las ventanas.

No requiere hibernación ni cambia la configuración de apagado. Si se interrumpe
bruscamente la alimentación, se utilizará el último estado guardado.
