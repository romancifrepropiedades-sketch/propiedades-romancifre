<?php
/* Ensayo del fragmento de WPForms (roman-cifre-admin/integraciones/wpforms-al-panel.php) SIN WordPress: se simulan las funciones de WordPress
   que usa, se le entrega una entrada de ejemplo (datos ficticios) del formulario 5 y se muestra qué mandaría y cómo reacciona a cada respuesta.
   Uso: php prueba_wpforms.php <fragmento.php> <dirección-del-sistema> */
define('ABSPATH', '/');
$G = array('acciones' => array(), 'meta' => array(), 'enviados' => array(), 'respuesta' => '', 'agendados' => 0, 'mails' => 0, 'insertados' => 0);
function add_action($t, $f, $p = 10, $a = 1) { global $G; $G['acciones'][$t][] = $f; }
function register_post_type() {} function wp_next_scheduled() { return false; } function wp_schedule_event() {}
function wp_schedule_single_event() { global $G; $G['agendados']++; }
function get_option($k, $d = false) { return $d; } function update_option() {}
function wp_strip_all_tags($s) { return trim(strip_tags((string) $s)); }
function get_the_title($id) { return 'Tasaciones en Belgrano'; }
function get_permalink($id) { return 'https://romancifre.com.ar/tasaciones-en-belgrano/'; }
function get_post_field($f, $id) { return 'tasaciones-en-belgrano'; }
function wp_generate_uuid4() { return '8f14e45f-ceea-4c67-9a1e-3b5d1c0a9e11'; }
function wp_insert_post($a) { global $G; $G['insertados']++; return 77; }
function update_post_meta($id, $k, $v) { global $G; $G['meta'][$id][$k] = $v; return true; }
function get_post_meta($id, $k, $s = false) { global $G; return $G['meta'][$id][$k] ?? ''; }
function delete_post_meta($id, $k) { global $G; unset($G['meta'][$id][$k]); }
function wp_slash($v) { return $v; } function wp_json_encode($v, $f = 0) { return json_encode($v, $f | JSON_UNESCAPED_UNICODE); }
function is_wp_error($x) { return false; }
function wp_remote_post($url, $args) { global $G; $G['enviados'][] = array('url' => $url, 'args' => $args); return array('code' => 200, 'body' => $G['respuesta']); }
function wp_remote_get() { return array('code' => 200, 'body' => '{}'); }
function wp_remote_retrieve_response_code($r) { return $r['code']; } function wp_remote_retrieve_body($r) { return $r['body']; } function wp_remote_retrieve_header($r, $h) { return ''; }
function wp_mail() { global $G; $G['mails']++; } function admin_url($p = '') { return 'https://romancifre.com.ar/wp-admin/' . $p; }
function error_log_silencioso() {}

list(, $fragmento, $sistema) = $argv;
$codigo = file_get_contents($fragmento);
$codigo = preg_replace("#const RCP_PANEL = '[^']*';#", "const RCP_PANEL = '" . $sistema . "';", $codigo, 1, $n);   // solo para el ensayo: la copia en memoria apunta al sistema
if ($n !== 1) { fwrite(STDERR, "No se encontró RCP_PANEL\n"); exit(2); }
$tmp = tempnam(sys_get_temp_dir(), 'rcp'); file_put_contents($tmp, $codigo); require $tmp; unlink($tmp);

$campos = array(
    array('name' => 'Nombre', 'type' => 'name', 'value' => 'PRUEBA Ana Pérez'),
    array('name' => 'Email', 'type' => 'email', 'value' => 'prueba@example.com'),
    array('name' => 'Whatsapp', 'type' => 'number', 'value' => '1155550000'),
    array('name' => 'Dejanos tu consulta', 'type' => 'textarea', 'value' => "Quiero tasar un departamento de 3 ambientes.\nGracias"),
);
$salida = array();
foreach (array('ok' => '{"ok":true,"id":"abc","duplicado":false,"mail":true,"eventos":0}', 'rechazo' => '{"ok":false,"error":"Faltan los datos de contacto."}', 'caido' => 'Service Unavailable') as $caso => $respuesta) {
    $G['meta'] = array(); $G['enviados'] = array(); $G['agendados'] = 0; $G['mails'] = 0; $G['respuesta'] = $respuesta;
    foreach ($G['acciones']['wpforms_process_complete'] as $f) $f($campos, array('post_id' => 3129), array('id' => 5), 1001);
    $e = $G['enviados'][0] ?? null;
    $salida[$caso] = array('url' => $e['url'] ?? null, 'cabeceras' => $e['args']['headers'] ?? null, 'cuerpo' => $e ? json_decode($e['args']['body'], true) : null,
        'estado' => $G['meta'][77]['rcp_estado'] ?? null, 'reintento_agendado' => $G['agendados'], 'tiene_pedido_guardado' => isset($G['meta'][77]['rcp_pedido']));
}
echo json_encode($salida, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT), "\n";
