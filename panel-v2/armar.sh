#!/bin/bash
# Une los bloques de partes/ en Code.gs (el panel de Google solo acepta un archivo .gs con todo).
cd "$(dirname "$0")/partes" || exit 1
cat a_config.gs b_clasificar.gs c_recepcion.gs d_agenda.gs e_panel.gs > ../Code.gs
printf '\n// ===================== CLAVES Y SESIONES (sin cambios respecto del panel anterior) =====================\n' >> ../Code.gs
cat b_claves.gs >> ../Code.gs
printf '\n// ===================== CUENTAS Y ACCESOS (sin cambios respecto del panel anterior) =====================\n' >> ../Code.gs
cat b_cuentas.gs f_instalacion.gs >> ../Code.gs
wc -l ../Code.gs
