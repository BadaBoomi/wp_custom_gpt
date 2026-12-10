<?php

namespace WpCustomGpt;

use WpCustomGpt\Api\ChatsController;
use WpCustomGpt\Api\FlowCodeController;
use WpCustomGpt\Api\RoomsController;
use WpCustomGpt\Api\SettingsController;
use WpCustomGpt\Database\MigrationRunner;
use WpCustomGpt\Repositories\ChatRepository;
use WpCustomGpt\Repositories\FlowCodeRepository;
use WpCustomGpt\Repositories\FlowFileRepository;
use WpCustomGpt\Repositories\FlowSessionRepository;
use WpCustomGpt\Repositories\RoomRepository;
use WpCustomGpt\Services\FlowFileService;
use WpCustomGpt\Services\FlowRuntimeService;
use WpCustomGpt\Services\OpenAiService;
use WpCustomGpt\Services\SettingsService;
use WpCustomGpt\Services\VolumeLimitService;

class Plugin
{
    private const ROOMS_SCRIPT_HANDLE = 'wpcgpt-rooms-frontend';
    private const CHATS_SCRIPT_HANDLE = 'wpcgpt-chats-frontend';
    private const CHAT_SCRIPT_HANDLE = 'wpcgpt-chat-frontend';
    private const SETTINGS_SCRIPT_HANDLE = 'wpcgpt-settings-frontend';
    private const FLOWS_ADMIN_SCRIPT_HANDLE = 'wpcgpt-flows-admin';
    private const VOLUME_ADMIN_SCRIPT_HANDLE = 'wpcgpt-volume-admin';
    private const CHAT_STYLE_HANDLE = 'wpcgpt-chat-frontend';
    private const COMMON_STYLE_HANDLE = 'wpcgpt-common-frontend';

    public static function activate(): void
    {
        MigrationRunner::migrate();
    }

    public function init(): void
    {
        MigrationRunner::maybeMigrate();

        add_action('rest_api_init', array($this, 'registerRestRoutes'));
        add_action('wp_enqueue_scripts', array($this, 'registerAssets'));
        add_action('admin_menu', array($this, 'registerAdminPages'));
        add_action('admin_enqueue_scripts', array($this, 'registerAdminAssets'));
        add_shortcode('wp_custom_gpt', array($this, 'renderRoomsShortcode'));
        add_shortcode('wp_custom_gpt_rooms', array($this, 'renderRoomsShortcode'));
        add_shortcode('wp_custom_gpt_chats', array($this, 'renderChatsShortcode'));
        add_shortcode('wp_custom_gpt_chat', array($this, 'renderChatShortcode'));
        add_shortcode('wp_custom_gpt_settings', array($this, 'renderSettingsShortcode'));
    }

    public function registerRestRoutes(): void
    {
        $settingsService = new SettingsService();
        $volumeLimitService = new VolumeLimitService();
        $openAiService = new OpenAiService($settingsService);
        $openAiService->setVolumeLimitService($volumeLimitService);
        $roomRepository = new RoomRepository();
        $chatRepository = new ChatRepository();
        $flowCodeRepository = new FlowCodeRepository();
        $flowFileRepository = new FlowFileRepository();
        $flowSessionRepository = new FlowSessionRepository();
        $flowFileService = new FlowFileService($flowFileRepository);
        $flowRuntimeService = new FlowRuntimeService($flowCodeRepository, $flowFileService);

        $settingsController = new SettingsController($settingsService, $volumeLimitService);
        $roomsController = new RoomsController($roomRepository);
        $chatsController = new ChatsController($chatRepository, $roomRepository, $openAiService, $flowSessionRepository, $flowRuntimeService, $settingsService, $volumeLimitService);
        $flowCodeController = new FlowCodeController($flowRuntimeService, $flowFileService);

        $settingsController->registerRoutes();
        $roomsController->registerRoutes();
        $chatsController->registerRoutes();
        $flowCodeController->registerRoutes();

        register_rest_route('wp-custom-gpt/v1', '/health', array(
            'methods' => 'GET',
            'callback' => function () {
                return rest_ensure_response(array(
                    'ok' => true,
                    'version' => WPCGPT_PLUGIN_VERSION,
                ));
            },
            'permission_callback' => '__return_true',
        ));
    }

    public function registerAssets(): void
    {
        $chatScriptPath = WPCGPT_PLUGIN_DIR . 'assets/js/chat.js';
        $chatScriptUrl  = WPCGPT_PLUGIN_URL . 'assets/js/chat.js';

        $chatScriptVersion = file_exists($chatScriptPath)
        ? (string) filemtime($chatScriptPath)
        : WPCGPT_PLUGIN_VERSION;

    wp_register_script(
        self::ROOMS_SCRIPT_HANDLE,
        WPCGPT_PLUGIN_URL . 'assets/js/rooms.js',
        array(),
        WPCGPT_PLUGIN_VERSION,
        array(
            'in_footer' => true,
            'strategy'   => 'defer',
        )
    );

    wp_register_script(
        self::CHATS_SCRIPT_HANDLE,
        WPCGPT_PLUGIN_URL . 'assets/js/chats.js',
        array(),
        WPCGPT_PLUGIN_VERSION,
        array(
            'in_footer' => true,
            'strategy'   => 'defer',
        )
    );

    wp_register_script(
        self::CHAT_SCRIPT_HANDLE,
        $chatScriptUrl,
        array(),
        $chatScriptVersion,
        array(
            'in_footer' => true,
            'strategy'   => 'defer',
        )
    );

    wp_register_style(
        self::CHAT_STYLE_HANDLE,
        WPCGPT_PLUGIN_URL . 'assets/css/chat.css',
        array(),
        WPCGPT_PLUGIN_VERSION
    );

    wp_register_style(
        self::COMMON_STYLE_HANDLE,
        WPCGPT_PLUGIN_URL . 'assets/css/chat.css',
        array(),
        WPCGPT_PLUGIN_VERSION
    );

    wp_register_script(
        self::SETTINGS_SCRIPT_HANDLE,
        WPCGPT_PLUGIN_URL . 'assets/js/settings.js',
        array(),
        WPCGPT_PLUGIN_VERSION,
        array(
            'in_footer' => true,
            'strategy'   => 'defer',
        )
    );

        $settingsService = new SettingsService();

        wp_localize_script(self::ROOMS_SCRIPT_HANDLE, 'WPCGPT_ROOMS_CONFIG', array(
            'restBase' => esc_url_raw(rest_url('wp-custom-gpt/v1')),
            'nonce' => wp_create_nonce('wp_rest'),
            'roomAttributes' => $settingsService->getRoomAttributes(),
        ));

        wp_localize_script(self::CHATS_SCRIPT_HANDLE, 'WPCGPT_CHATS_CONFIG', array(
            'restBase' => esc_url_raw(rest_url('wp-custom-gpt/v1')),
            'nonce' => wp_create_nonce('wp_rest'),
            'roomAttributes' => $settingsService->getRoomAttributes(),
        ));

        wp_localize_script(self::CHAT_SCRIPT_HANDLE, 'WPCGPT_CHAT_CONFIG', array(
            'restBase' => esc_url_raw(rest_url('wp-custom-gpt/v1')),
            'nonce' => wp_create_nonce('wp_rest'),
        ));

        wp_localize_script(self::SETTINGS_SCRIPT_HANDLE, 'WPCGPT_SETTINGS_CONFIG', array(
            'restBase' => esc_url_raw(rest_url('wp-custom-gpt/v1')),
            'nonce' => wp_create_nonce('wp_rest'),
            'roomAttributes' => (new SettingsService())->getRoomAttributes(),
        ));
    }

    public function registerAdminPages(): void
    {
        add_menu_page(
            'WP Custom GPT',
            'Custom GPT',
            'manage_options',
            'wpcgpt-flows',
            array($this, 'renderFlowsAdminPage'),
            'dashicons-editor-code',
            65
        );

        add_submenu_page(
            'wpcgpt-flows',
            'Volume Management',
            'Volume Management',
            'manage_options',
            'wpcgpt-volume',
            array($this, 'renderVolumeAdminPage')
        );
    }

    public function registerAdminAssets(string $hookSuffix): void
    {
        $hookSuffix = (string) $hookSuffix;
        $isFlowsAdminPage = strpos($hookSuffix, 'wpcgpt-flows') !== false;
        $isVolumeAdminPage = strpos($hookSuffix, 'wpcgpt-volume') !== false;

        if ($isFlowsAdminPage) {
            wp_register_script(
                self::FLOWS_ADMIN_SCRIPT_HANDLE,
                WPCGPT_PLUGIN_URL . 'assets/js/flow-admin.js',
                array(),
                WPCGPT_PLUGIN_VERSION,
                true
            );

            wp_localize_script(self::FLOWS_ADMIN_SCRIPT_HANDLE, 'WPCGPT_FLOW_ADMIN_CONFIG', array(
                'restBase' => esc_url_raw(rest_url('wp-custom-gpt/v1')),
                'nonce' => wp_create_nonce('wp_rest'),
                'defaultFlowCode' => $this->getDefaultFlowTemplate(),
            ));

            wp_enqueue_script(self::FLOWS_ADMIN_SCRIPT_HANDLE);
        }

        if ($isVolumeAdminPage) {
            wp_register_script(
                self::VOLUME_ADMIN_SCRIPT_HANDLE,
                WPCGPT_PLUGIN_URL . 'assets/js/volume-admin.js',
                array(),
                WPCGPT_PLUGIN_VERSION,
                true
            );

            wp_localize_script(self::VOLUME_ADMIN_SCRIPT_HANDLE, 'WPCGPT_VOLUME_ADMIN_CONFIG', array(
                'restBase' => esc_url_raw(rest_url('wp-custom-gpt/v1')),
                'nonce' => wp_create_nonce('wp_rest'),
            ));

            wp_enqueue_script(self::VOLUME_ADMIN_SCRIPT_HANDLE);
        }
    }

    public function renderFlowsAdminPage(): void
    {
        if (!current_user_can('manage_options')) {
            echo '<div class="wrap"><p>Sie haben keine Berechtigung, Flows zu verwalten.</p></div>';
            return;
        }

        echo '<div class="wrap">';
        echo '  <h1>WP Custom GPT Flow-Verwaltung</h1>';
        echo '  <p>Verwalten Sie serverseitige Flow-Handler nach Flow-Typ. Der Code wird in der WordPress-Datenbank gespeichert und fuer laufende Flow-Sitzungen ausgefuehrt.</p>';
        echo '  <div id="wpcgpt-flow-admin-app" style="max-width:1100px;">';
        echo '    <p><label for="wpcgpt-flow-type"><strong>Flow-Typ</strong></label><br />';
        echo '    <input id="wpcgpt-flow-type" type="text" placeholder="collect_contact" style="width:100%;max-width:360px;" /></p>';
        echo '    <p><button type="button" id="wpcgpt-flow-load" class="button">Laden</button> <button type="button" id="wpcgpt-flow-list" class="button">Auflisten</button> <button type="button" id="wpcgpt-flow-template" class="button">Vorlage einfuegen</button></p>';
        echo '    <p><label><input id="wpcgpt-openai-debug-enabled" type="checkbox" /> OpenAI-Debug-Protokoll aktivieren (Request/Response im Server-Log)</label> <button type="button" id="wpcgpt-openai-debug-save" class="button">Debug-Einstellung speichern</button></p>';
        echo '    <p><label><input id="wpcgpt-ai-fallback-enabled" type="checkbox" /> AI Fallback aktivieren falls Flow beendet oder abgebrochen</label> <button type="button" id="wpcgpt-ai-fallback-save" class="button">Fallback-Einstellung speichern</button></p>';
        echo '    <p><button type="button" id="wpcgpt-openai-debug-load" class="button">OpenAI-Debug-Log laden</button></p>';
        echo '    <pre id="wpcgpt-openai-debug-output" style="background:#fff;border:1px solid #ccd0d4;padding:10px;max-height:260px;overflow:auto;"></pre>';
        echo '    <p><button type="button" id="wpcgpt-table-integrity-verify" class="button">Tabellen-Integritaet nur pruefen</button> <button type="button" id="wpcgpt-table-integrity-check" class="button">Tabellen-Integritaet pruefen und reparieren</button></p>';
        echo '    <pre id="wpcgpt-table-integrity-output" style="background:#fff;border:1px solid #ccd0d4;padding:10px;max-height:200px;overflow:auto;"></pre>';
        echo '    <p><label for="wpcgpt-flow-code"><strong>Flow-PHP-Code (Funktionsinhalt, ohne &lt;?php-Tag)</strong></label><br />';
        echo '    <textarea id="wpcgpt-flow-code" rows="20" style="width:100%;font-family:Consolas,Monaco,monospace;"></textarea></p>';
        echo '    <p><button type="button" id="wpcgpt-flow-validate" class="button button-secondary">Validieren</button> <button type="button" id="wpcgpt-flow-save" class="button button-primary">Aktive Version speichern</button> <button type="button" id="wpcgpt-flow-deactivate" class="button">Deaktivieren</button></p>';
        echo '    <hr />';
        echo '    <h2>Flow-Dateien</h2>';
        echo '    <p>Dateien fuer diesen Flow-Typ hochladen (xlsx, xls, csv, ods, tsv, txt, json; max. 10 MB).</p>';
        echo '    <p><input id="wpcgpt-flow-file-input" type="file" /> <button type="button" id="wpcgpt-flow-file-upload" class="button button-secondary">Datei hochladen</button> <button type="button" id="wpcgpt-flow-file-refresh" class="button">Dateiliste aktualisieren</button></p>';
        echo '    <p><label for="wpcgpt-flow-file-delete-id">Zu löschende Datei-ID</label> <input id="wpcgpt-flow-file-delete-id" type="number" min="1" style="width:100px;" /> <button type="button" id="wpcgpt-flow-file-delete" class="button">Datei löschen</button></p>';
        echo '    <pre id="wpcgpt-flow-files-output" style="background:#fff;border:1px solid #ccd0d4;padding:10px;max-height:240px;overflow:auto;"></pre>';
        echo '    <pre id="wpcgpt-flow-list-output" style="background:#fff;border:1px solid #ccd0d4;padding:10px;max-height:240px;overflow:auto;"></pre>';
        echo '    <p id="wpcgpt-flow-status" aria-live="polite"></p>';
        echo '  </div>';
        echo '</div>';
    }

    public function renderVolumeAdminPage(): void
    {
        if (!current_user_can('manage_options')) {
            echo '<div class="wrap"><p>Sie haben keine Berechtigung, Volumen zu verwalten.</p></div>';
            return;
        }

        $volumeService = new VolumeLimitService();
        $roles = $volumeService->getAvailableRoles();
        $quotaRows = $volumeService->getRoleQuotas();
        $users = $volumeService->getUserOverview();
        $log = $volumeService->getAuditLog();
        $month = $volumeService->normalizeMonth();

        echo '<div class="wrap">';
        echo '  <h1>Volumenverwaltung</h1>';
        echo '  <h2 class="nav-tab-wrapper">';
        echo '    <a class="nav-tab nav-tab-active" href="#volumes">Volumenkonfiguration</a>';
        echo '    <a class="nav-tab" href="#users">Benutzerverwaltung</a>';
        echo '    <a class="nav-tab" href="#log">Konfigurationsprotokoll</a>';
        echo '  </h2>';

        echo '  <div id="volumes" class="nav-tab-panel" style="display:block;padding-top:20px;">';
        echo '    <table class="widefat striped"><thead><tr><th>Rolle</th><th>Millionen Tokens/Monat</th><th>Aktion</th></tr></thead><tbody>';
        foreach ($roles as $roleKey => $roleLabel) {
            $quota = isset($quotaRows[$roleKey]) ? (int) $quotaRows[$roleKey] : 0;
            echo '<tr data-role="' . esc_attr($roleKey) . '" data-role-label="' . esc_attr($roleLabel) . '" data-role-quota="' . esc_attr((string) $quota) . '"><td>' . esc_html($roleLabel) . '</td><td>' . esc_html((string) $quota) . '</td><td><button type="button" class="button js-volume-role-edit" data-role="' . esc_attr($roleKey) . '">Bearbeiten</button></td></tr>';
        }
        echo '    </tbody></table>';
        echo '    <p><strong>Aktueller Monat:</strong> ' . esc_html($month) . '</p>';
        echo '    <p><em>Die REST-Endpunkte <code>/wp-json/wp-custom-gpt/v1/volume/roles</code> und <code>/wp-json/wp-custom-gpt/v1/volume/users/{id}</code> übernehmen die eigentlichen Änderungen.</em></p>';
        echo '  </div>';

        echo '  <div id="wpcgpt-volume-role-modal" class="wrap" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:9999;align-items:center;justify-content:center;">';
        echo '    <div style="background:#fff;max-width:420px;width:90%;padding:20px;border-radius:6px;box-shadow:0 10px 26px rgba(0,0,0,0.2);">';
        echo '      <h3 style="margin-top:0;">Rollen-Limit bearbeiten</h3>';
        echo '      <p id="wpcgpt-volume-role-modal-role" style="margin-top:0;"></p>';
        echo '      <p><label for="wpcgpt-volume-role-modal-input"><strong>Millionen Tokens/Monat</strong></label><br />';
        echo '      <input id="wpcgpt-volume-role-modal-input" type="number" min="0" step="1" value="0" style="width:100%;" /></p>';
        echo '      <p style="margin-bottom:0;text-align:right;">';
        echo '        <button type="button" class="button button-secondary" id="wpcgpt-volume-role-modal-cancel">Abbrechen</button> ';
        echo '        <button type="button" class="button button-primary" id="wpcgpt-volume-role-modal-save">Speichern</button>';
        echo '      </p>';
        echo '    </div>';
        echo '  </div>';

        echo '  <div id="wpcgpt-volume-user-role-modal" class="wrap" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:9999;align-items:center;justify-content:center;">';
        echo '    <div style="background:#fff;max-width:420px;width:90%;padding:20px;border-radius:6px;box-shadow:0 10px 26px rgba(0,0,0,0.2);">';
        echo '      <h3 style="margin-top:0;">Benutzerrolle bearbeiten</h3>';
        echo '      <p id="wpcgpt-volume-user-role-modal-user" style="margin-top:0;"></p>';
        echo '      <p><label for="wpcgpt-volume-user-role-modal-select"><strong>Rolle mit Volumeninformationen</strong></label><br />';
        echo '      <select id="wpcgpt-volume-user-role-modal-select" style="width:100%;"></select></p>';
        echo '      <p style="margin-bottom:0;text-align:right;">';
        echo '        <button type="button" class="button button-secondary" id="wpcgpt-volume-user-role-modal-cancel">Abbrechen</button> ';
        echo '        <button type="button" class="button button-primary" id="wpcgpt-volume-user-role-modal-save">Speichern</button>';
        echo '      </p>';
        echo '    </div>';
        echo '  </div>';

        echo '  <div id="users" class="nav-tab-panel" style="display:none;padding-top:20px;">';
        echo '    <table class="widefat striped"><thead><tr><th>Benutzer</th><th>Rolle</th><th>Eingang</th><th>Ausgang</th><th>Verbraucht</th><th>Verbleibend</th><th>Status</th><th>Aktion</th></tr></thead><tbody>';
        foreach ($users as $user) {
            $status = !empty($user['blocked']) ? 'Gesperrt' : 'Aktiv';
            $userId = (int) ($user['user_id'] ?? 0);
            $userRecord = get_userdata($userId);
            $userRoleKeys = is_array($userRecord->roles ?? null) ? array_values(array_filter(array_map(static function ($roleKey): string {
                $sanitized = sanitize_key((string) $roleKey);
                return $sanitized === '' ? '' : $sanitized;
            }, (array) ($userRecord->roles ?? array())))) : array();
            $displayRoles = array_values(array_unique(array_filter($userRoleKeys, static function (string $roleKey): bool {
                return $roleKey !== '' && $GLOBALS['wp_roles'] instanceof \WP_Roles && isset($GLOBALS['wp_roles']->roles[$roleKey]) && $GLOBALS['wp_roles']->roles[$roleKey]['name'] !== '' && $GLOBALS['wp_roles']->roles[$roleKey]['name'] !== null;
            })));
            $quotaRoles = array();
            foreach ($displayRoles as $roleKey) {
                if ($volumeService->getRoleQuota($roleKey) > 0) {
                    $quotaRoles[] = $roleKey;
                }
            }
            $warning = count($quotaRoles) > 1;
            $roleText = '';
            if (empty($quotaRoles)) {
                $roleText = '-';
            } else {
                $roleText = implode(', ', array_map(static function (string $roleKey) use ($roles): string {
                    return (string) ($roles[$roleKey] ?? ucfirst(str_replace(array('-', '_'), ' ', $roleKey)));
                }, $quotaRoles));
            }
            if ($warning) {
                $roleText .= ' <span title="Mehrere Rollen mit Volumeninformationen vorhanden" style="color:#d63638; font-weight:700;">⚠</span>';
            }
            echo '<tr data-user-roles="' . esc_attr(implode(',', $quotaRoles)) . '" data-user-role="' . esc_attr((string) ($user['assigned_role'] ?? '')) . '"><td>' . esc_html((string) ($user['display_name'] ?: $user['user_login'])) . '</td>';
            echo '<td>' . $roleText . '</td>';
            echo '<td>' . esc_html((string) $user['input_tokens']) . '</td><td>' . esc_html((string) $user['output_tokens']) . '</td><td>' . esc_html((string) $user['used_tokens']) . '</td><td>' . esc_html((string) $user['remaining_tokens']) . '</td><td>' . esc_html($status) . '</td><td><button type="button" class="button js-volume-user-edit" data-user-id="' . esc_attr((string) $userId) . '" data-user-role="' . esc_attr((string) ($user['assigned_role'] ?? '')) . '">Bearbeiten</button></td></tr>';
        }
        echo '    </tbody></table>';
        echo '  </div>';

        echo '  <div id="log" class="nav-tab-panel" style="display:none;padding-top:20px;">';
        echo '    <table class="widefat striped"><thead><tr><th>Zeit</th><th>Aktion</th><th>Benutzer</th><th>Rolle</th><th>Alt</th><th>Neu</th></tr></thead><tbody>';
        foreach ($log as $entry) {
            echo '<tr><td>' . esc_html((string) ($entry['created_at'] ?? '')) . '</td><td>' . esc_html((string) ($entry['event_type'] ?? '')) . '</td><td>' . esc_html((string) ($entry['user_id'] ?: '-')) . '</td><td>' . esc_html((string) ($entry['role_name'] ?: '-')) . '</td><td>' . esc_html((string) ($entry['old_value'] ?? '')) . '</td><td>' . esc_html((string) ($entry['new_value'] ?? '')) . '</td></tr>';
        }
        echo '    </tbody></table>';
        echo '  </div>';
        echo '</div>';
    }

    private function getDefaultFlowTemplate(): string
    {
        return implode("\n", array(
            '$mode = isset($context[\'mode\']) ? (string) $context[\'mode\'] : \'turn\';',
            '$state = isset($context[\'session\'][\'state\']) && is_array($context[\'session\'][\'state\']) ? $context[\'session\'][\'state\'] : array();',
            '',
            'if ($mode === \'initial\') {',
            '    return array(',
            '        \'initial_prompt\' => \'Willkommen. Wie kann ich helfen?\',',
            '        \'status\' => \'running\',',
            '        \'state\' => $state,',
            '    );',
            '}',
            '',
            '$userInput = isset($context[\'user_input\']) ? trim((string) $context[\'user_input\']) : \'\';',
            '',
            'return array(',
            '    \'assistant_reply\' => \'Du hast gesagt: \'. $userInput,',
            '    \'status\' => \'completed\',',
            '    \'state\' => $state,',
            ');',
        ));
    }

    public function renderRoomsShortcode($atts = array()): string
    {
        if (!is_user_logged_in()) {
            return '<p>Bitte melden Sie sich an, um WP Custom GPT zu nutzen.</p>';
        }

        $atts = shortcode_atts(array(
            'chats_page' => '',
            'width' => '',
            'max_width' => '',
            'min_width' => '',
        ), $atts, 'wp_custom_gpt_rooms');

        $chatsPage = $this->resolvePageUrl((string) $atts['chats_page']);
        $frontendUiConfig = $this->getFrontendUiConfig();
        $themeStyle = $this->buildThemeStyleAttribute($frontendUiConfig['theme']);
        $roomAttributesJson = $this->encodeRoomAttributes();
        $containerStyle = $this->buildSizingStyle($atts, $themeStyle);

        wp_enqueue_script(self::ROOMS_SCRIPT_HANDLE);
        wp_enqueue_style(self::COMMON_STYLE_HANDLE);

        $html = '';
        $html .= '<div id="wpcgpt-rooms-app" class="wpcgpt-app" style="' . esc_attr($containerStyle) . '" data-chats-page="' . esc_attr($chatsPage) . '" data-room-attributes="' . esc_attr($roomAttributesJson) . '">';
        $html .= '  <div class="wpcgpt-header">';
        $html .= '    <h2>Raumverwaltung</h2>';
        $html .= '  </div>';
        $html .= '  <div class="wpcgpt-create">';
        $html .= '    <input id="wpcgpt-room-name" type="text" maxlength="120" placeholder="Neuer Raumname" />';
        $html .= '    <button type="button" id="wpcgpt-create-room">Raum erstellen</button>';
        $html .= '  </div>';
        $html .= '  <ul id="wpcgpt-room-list"></ul>';
        $html .= '  <p id="wpcgpt-status" aria-live="polite"></p>';
        $html .= '</div>';

        return $html;
    }

    public function renderChatsShortcode($atts = array()): string
    {
        if (!is_user_logged_in()) {
            return '<p>Bitte melden Sie sich an, um WP Custom GPT zu nutzen.</p>';
        }

        $roomId = isset($_GET['room_id']) ? absint($_GET['room_id']) : 0;
        if ($roomId <= 0) {
            return '<p>room_id fehlt in der URL. Öffnen Sie diese Seite aus der Raumverwaltung.</p>';
        }

        $atts = shortcode_atts(array(
            'rooms_page' => '',
            'chat_page' => '',
            'width' => '',
            'max_width' => '',
            'min_width' => '',
        ), $atts, 'wp_custom_gpt_chats');

        $roomsPage = $this->resolvePageUrl((string) $atts['rooms_page']);
        $chatPage = $this->resolvePageUrl((string) $atts['chat_page']);
        $configurationEntriesJson = $this->encodeConfigurationEntries();
        $roomAttributesJson = $this->encodeRoomAttributes();
        $frontendUiConfig = $this->getFrontendUiConfig();
        $themeStyle = $this->buildThemeStyleAttribute($frontendUiConfig['theme']);
        $containerStyle = $this->buildSizingStyle($atts, $themeStyle);

        wp_enqueue_script(self::CHATS_SCRIPT_HANDLE);
        wp_enqueue_style(self::COMMON_STYLE_HANDLE);

        $html = '';
        $html .= '<div id="wpcgpt-chats-app" class="wpcgpt-app" style="' . esc_attr($containerStyle) . '" data-room-id="' . esc_attr((string) $roomId) . '" data-chat-page="' . esc_attr($chatPage) . '" data-rooms-page="' . esc_attr($roomsPage) . '" data-configuration-entries="' . esc_attr($configurationEntriesJson) . '" data-room-attributes="' . esc_attr($roomAttributesJson) . '">';
        $html .= '  <div class="wpcgpt-header">';
        $html .= '    <h2>Chatverwaltung</h2>';
        $html .= '    <div class="wpcgpt-header-actions">';
        $html .= '      <button type="button" id="wpcgpt-back-rooms">Zurück zu den Räumen</button>';
        $html .= '    </div>';
        $html .= '  </div>';
        $html .= '  <p id="wpcgpt-room-label"></p>';
        $html .= '  <div class="wpcgpt-create">';
        $html .= '    <input id="wpcgpt-chat-title" type="text" maxlength="120" placeholder="Neuer Chat-Titel" />';
        $html .= '    <label for="wpcgpt-chat-configuration" class="screen-reader-text">Zweck</label>';
        $html .= '    <select id="wpcgpt-chat-configuration" required></select>';
        $html .= '    <button type="button" id="wpcgpt-create-chat">Chat erstellen</button>';
        $html .= '  </div>';
        $html .= '  <ul id="wpcgpt-chat-list"></ul>';
        $html .= '  <p id="wpcgpt-status" aria-live="polite"></p>';
        $html .= '</div>';

        return $html;
    }

    public function renderChatShortcode($atts = array()): string
    {
        $atts = shortcode_atts(array(
            'chats_page' => '',
            'config_id' => '0',
        ), $atts, 'wp_custom_gpt_chat');

        $settingsService = new SettingsService();
        $transientModeEnabled = $settingsService->isTransientModeEnabled();
        $transientConfigId = absint((string) ($atts['config_id'] ?? '0'));
        $useTransientMode = $transientModeEnabled && $transientConfigId > 0;

        if ($transientConfigId > 0 && !$transientModeEnabled) {
            return '<p>Transient Mode ist deaktiviert. Aktivieren Sie ihn in den Einstellungen oder öffnen Sie den Chat ueber die Chatverwaltung.</p>';
        }

        if (!$useTransientMode && !is_user_logged_in()) {
            return '<p>Bitte melden Sie sich an, um WP Custom GPT zu nutzen.</p>';
        }

        $chatId = $useTransientMode ? 0 : (isset($_GET['chat_id']) ? absint($_GET['chat_id']) : 0);
        $roomId = $useTransientMode ? 0 : (isset($_GET['room_id']) ? absint($_GET['room_id']) : 0);
        if (!$useTransientMode && $chatId <= 0) {
            return '<p>chat_id fehlt in der URL. Öffnen Sie diese Seite aus der Chatverwaltung.</p>';
        }

        $atts = shortcode_atts(array(
            'chats_page' => '',
            'width' => '',
            'max_width' => '',
            'min_width' => '',
        ), $atts, 'wp_custom_gpt_chat');

        $chatsPage = $this->resolvePageUrl((string) $atts['chats_page']);
        $frontendUiConfig = $this->getFrontendUiConfig();
        $themeStyle = $this->buildThemeStyleAttribute($frontendUiConfig['theme']);
        $containerStyle = $this->buildSizingStyle($atts, $themeStyle);
        $assistantIconUrl = (string) $frontendUiConfig['assistant_icon_url'];
        $roomAttributesJson = $this->encodeRoomAttributes();
        $transientPrompt = '';
        $chatTitle = '';

        if ($useTransientMode) {
            $entry = $settingsService->findConfigurationEntryById($transientConfigId);
            if (!$entry) {
                return '<p>Konfigurationseintrag fuer Transient Mode nicht gefunden.</p>';
            }

            if (!empty($entry['iconUrl'])) {
                $assistantIconUrl = esc_url_raw((string) $entry['iconUrl']);
            }

            $transientPrompt = (string) ($entry['prompt'] ?? '');
        }

        if (!$useTransientMode) {
            $chatRepository = new ChatRepository();
            $chat = $chatRepository->getChatForUser($chatId, (int) get_current_user_id());
            if (is_array($chat)) {
                $chatTitle = (string) ($chat['title'] ?? '');
            }
            if (is_array($chat) && !empty($chat['config_icon_url'])) {
                $assistantIconUrl = esc_url_raw((string) $chat['config_icon_url']);
            }
        }

        wp_enqueue_script(self::CHAT_SCRIPT_HANDLE);
        wp_enqueue_style(self::CHAT_STYLE_HANDLE);

        $html = '';
        $html .= '<div id="wpcgpt-chat-app" class="wpcgpt-app" style="' . esc_attr($containerStyle) . '" data-chat-id="' . esc_attr((string) $chatId) . '" data-chat-title="' . esc_attr($chatTitle) . '" data-room-id="' . esc_attr((string) $roomId) . '" data-chats-page="' . esc_attr($chatsPage) . '" data-assistant-icon-url="' . esc_attr($assistantIconUrl) . '" data-transient-mode="' . ($useTransientMode ? '1' : '0') . '" data-transient-config-id="' . esc_attr((string) $transientConfigId) . '" data-transient-prompt="' . esc_attr($transientPrompt) . '" data-room-attributes="' . esc_attr($roomAttributesJson) . '">';
        $html .= '  <div class="wpcgpt-header">';
        $html .= '    <h2>' . ($useTransientMode ? 'Chat (Transient Mode)' : 'Chat') . '</h2>';
        $html .= '    <div class="wpcgpt-header-actions">';
        $html .= '      <button type="button" id="wpcgpt-back-chats">Zurück zu den Chats</button>';
        $html .= '    </div>';
        $html .= '  </div>';
        $html .= '  <p id="wpcgpt-room-label"' . ($useTransientMode ? ' style="display:none;"' : '') . '></p>';
        $html .= '  <div id="wpcgpt-message-output" class="wpcgpt-chat-window"></div>';
        $html .= '  <div class="wpcgpt-create">';
        $html .= '    <div id="wpcgpt-action-buttons" style="display:flex;flex-wrap:wrap;gap:8px;width:100%;max-width:100%;"></div>';
        $html .= '  </div>';
        $html .= '  <div class="wpcgpt-create">';
        $html .= '    <textarea id="wpcgpt-message-input" rows="4" placeholder="Nachricht eingeben" style="width:100%;max-width:100%;box-sizing:border-box;"></textarea>';
        $html .= '  </div>';
        $html .= '  <div class="wpcgpt-create">';
        $html .= '    <div class="wpcgpt-chat-controls">';
        $html .= '      <button type="button" id="wpcgpt-send-message">Senden</button>';
        $html .= '      <button type="button" id="wpcgpt-export-pdf" class="wpcgpt-export-button" aria-label="Chatverlauf als PDF exportieren" title="Chatverlauf als PDF exportieren">';
        $html .= '        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">';
        $html .= '          <path d="M7 3.75h7l4 4v4M14 3.75v4h4M5 11.75v7.5c0 .55.45 1 1 1h8M3.75 16h6.5M7 12.75v6.5M17 14.25v7m-3-3 3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />';
        $html .= '        </svg>';
        $html .= '      </button>';
        $html .= '    </div>';
        $html .= '  </div>';
        $html .= '  <p id="wpcgpt-status" aria-live="polite"></p>';
        $html .= '</div>';

        return $html;
    }

    public function renderSettingsShortcode(): string
    {
        if (!current_user_can('manage_options')) {
            return '<p>Sie haben keine Berechtigung, die WP Custom GPT Einstellungen zu verwalten.</p>';
        }

        wp_enqueue_script(self::SETTINGS_SCRIPT_HANDLE);
        wp_enqueue_style(self::COMMON_STYLE_HANDLE);
        wp_enqueue_media();

        $settingsService = new SettingsService();
        $fontFamilies = $settingsService->getFontFamilies();

        $fontOptionsHtml = '';
        foreach ($fontFamilies as $fontValue => $fontLabel) {
            $fontOptionsHtml .= '<option value="' . esc_attr((string) $fontValue) . '">' . esc_html((string) $fontLabel) . '</option>';
        }

        $html = '';
        $html .= '<div id="wpcgpt-settings-app" class="wpcgpt-settings-app">';
        $html .= '  <h2>WP Custom GPT Einstellungen</h2>';
        $html .= '  <div class="wpcgpt-settings-tabs" role="tablist" aria-label="Einstellungsbereiche">';
        $html .= '    <button type="button" id="wpcgpt-tab-general" class="wpcgpt-tab-button is-active" data-tab="general" role="tab" aria-selected="true">Allgemein</button>';
        $html .= '    <button type="button" id="wpcgpt-tab-chat-types" class="wpcgpt-tab-button" data-tab="chat-types" role="tab" aria-selected="false">Chat-Typen</button>';
        $html .= '    <button type="button" id="wpcgpt-tab-room-attributes" class="wpcgpt-tab-button" data-tab="room-attributes" role="tab" aria-selected="false">Raum-Attribute</button>';
        $html .= '    <button type="button" id="wpcgpt-tab-appearance" class="wpcgpt-tab-button" data-tab="appearance" role="tab" aria-selected="false">Farben und Schriften</button>';
        $html .= '    <button type="button" id="wpcgpt-tab-logging-debug" class="wpcgpt-tab-button" data-tab="logging-debug" role="tab" aria-selected="false">Logging &amp; Debug</button>';
        $html .= '  </div>';
        $html .= '  <form id="wpcgpt-settings-form">';
        $html .= '    <section id="wpcgpt-settings-tab-general" class="wpcgpt-settings-tab-panel is-active" data-tab-panel="general" role="tabpanel" aria-labelledby="wpcgpt-tab-general">';
        $html .= '      <p><label for="wpcgpt-api-key">API-Key (leer lassen, um den aktuellen zu behalten)</label><br />';
        $html .= '      <input id="wpcgpt-api-key" type="password" autocomplete="off" style="width:100%;max-width:640px;" /></p>';
        $html .= '      <p id="wpcgpt-api-key-current"></p>';
        $html .= '      <p><label><input id="wpcgpt-transient-mode-enabled" type="checkbox" /> Transient Mode aktivieren</label><br />';
        $html .= '      <span class="description">Wenn aktiv, kann der Chat-Shortcode mit <code>config_id</code> einen nicht-persistenten, nicht benutzer- und nicht raumgebundenen Dialog starten.</span></p>';
        $html .= '    </section>';
        $html .= '    <section id="wpcgpt-settings-tab-chat-types" class="wpcgpt-settings-tab-panel" data-tab-panel="chat-types" role="tabpanel" aria-labelledby="wpcgpt-tab-chat-types" hidden>';
        $html .= '      <h3>Konfigurationseintraege</h3>';
        $html .= '      <p>Eintraege fuer die Auswahl beim Erstellen eines neuen Chats. Das Feld <strong>Prompt</strong> definiert die erste Assistenten-Ausgabe (Begruessung). Der <strong>Agent Prompt</strong> wird beim OpenAI-Aufruf als Instruktion uebergeben. Fuer OpenAI werden zusaetzlich <strong>Vector-Store-ID</strong> und <strong>Modell</strong> pro Eintrag verwendet.</p>';
        $html .= '      <p class="description">Erlaubte Werte fuer <strong>Attr prereq</strong> und <strong>Attr prov</strong>: nur Attribute aus dem Tab <strong>Raum-Attribute</strong>.</p>';
        $html .= '      <table id="wpcgpt-configuration-table" style="width:100%;max-width:1200px;border-collapse:collapse;">';
        $html .= '        <thead><tr>';
        $html .= '          <th style="text-align:left;">ID</th>';
        $html .= '          <th style="text-align:left;">Zweck</th>';
        $html .= '          <th style="text-align:left;">Prompt</th>';
        $html .= '          <th style="text-align:left;">Agent Prompt</th>';
        $html .= '          <th style="text-align:left;">Max per room</th>';
        $html .= '          <th style="text-align:left;">Attr prereq</th>';
        $html .= '          <th style="text-align:left;">Attr prov</th>';
        $html .= '          <th style="text-align:left;">Vector-Store-ID</th>';
        $html .= '          <th style="text-align:left;">Modell</th>';
        $html .= '          <th style="text-align:left;">Icon</th>';
        $html .= '          <th></th>';
        $html .= '        </tr></thead>';
        $html .= '        <tbody id="wpcgpt-configuration-rows"></tbody>';
        $html .= '      </table>';
        $html .= '      <p><button type="button" id="wpcgpt-configuration-add">Eintrag hinzufuegen</button></p>';
        $html .= '      <hr />';
        $html .= '      <h4>Konfigurations-Aenderungsprotokoll</h4>';
        $html .= '      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-bottom:8px;">';
        $html .= '        <p style="margin:0;"><label for="wpcgpt-configuration-log-filter-user">Benutzer</label><br /><select id="wpcgpt-configuration-log-filter-user" style="min-width:180px;"><option value="">Alle</option></select></p>';
        $html .= '        <p style="margin:0;"><label for="wpcgpt-configuration-log-filter-field">Feld</label><br /><select id="wpcgpt-configuration-log-filter-field" style="min-width:180px;"><option value="">Alle</option><option value="label">label</option><option value="prompt">prompt</option><option value="agentprompt">agentPrompt</option><option value="vectorstoreid">vectorStoreId</option><option value="model">model</option><option value="iconid">iconId</option><option value="maxperroom">maxPerRoom</option><option value="attrprereq">attrPrereq</option><option value="attrprov">attrProv</option></select></p>';
        $html .= '        <p style="margin:0;"><label for="wpcgpt-configuration-log-filter-date-from">Von</label><br /><input id="wpcgpt-configuration-log-filter-date-from" type="date" /></p>';
        $html .= '        <p style="margin:0;"><label for="wpcgpt-configuration-log-filter-date-to">Bis</label><br /><input id="wpcgpt-configuration-log-filter-date-to" type="date" /></p>';
        $html .= '        <p style="margin:0;"><button type="button" class="button" id="wpcgpt-configuration-log-load">Protokoll laden</button></p>';
        $html .= '      </div>';
        $html .= '      <table id="wpcgpt-configuration-log-table" class="widefat striped" style="max-width:1200px;">';
        $html .= '        <thead><tr><th>Zeitstempel (UTC)</th><th>Benutzer</th><th>Config-ID</th><th>Feld</th><th>Alter Wert</th></tr></thead>';
        $html .= '        <tbody id="wpcgpt-configuration-log-rows"><tr><td colspan="5">Noch keine Eintraege geladen.</td></tr></tbody>';
        $html .= '      </table>';
        $html .= '    </section>';
        $html .= '    <section id="wpcgpt-settings-tab-room-attributes" class="wpcgpt-settings-tab-panel" data-tab-panel="room-attributes" role="tabpanel" aria-labelledby="wpcgpt-tab-room-attributes" hidden>';
        $html .= '      <h3>Raum-Attribute</h3>';
        $html .= '      <p>Die Reihenfolge hier bestimmt die Reihenfolge der Raum-Attribute in der Anzeige. Attribute, die hier nicht aufgefuehrt sind, werden im Raum nicht angezeigt.</p>';
        $html .= '      <div id="wpcgpt-room-attribute-rows" style="display:flex;flex-direction:column;gap:10px;max-width:640px;"></div>';
        $html .= '      <p><button type="button" id="wpcgpt-room-attribute-add">Attribut hinzufuegen</button></p>';
        $html .= '    </section>';
        $html .= '    <section id="wpcgpt-settings-tab-appearance" class="wpcgpt-settings-tab-panel" data-tab-panel="appearance" role="tabpanel" aria-labelledby="wpcgpt-tab-appearance" hidden>';
        $html .= '      <h3>Darstellung fuer Chat, Chatverwaltung und Raumverwaltung</h3>';
        $html .= '      <div class="wpcgpt-icon-picker" id="wpcgpt-default-assistant-icon-picker">';
        $html .= '        <label><strong>Standard-Icon Agent</strong></label>';
        $html .= '        <input id="wpcgpt-assistant-icon-id" type="hidden" value="0" />';
        $html .= '        <div id="wpcgpt-assistant-icon-preview" class="wpcgpt-icon-preview" aria-live="polite"></div>';
        $html .= '        <p><button type="button" id="wpcgpt-assistant-icon-upload">Icon hochladen/waehlen</button> <button type="button" id="wpcgpt-assistant-icon-remove">Icon entfernen</button></p>';
        $html .= '        <p class="description">Dieses Icon wird fuer alle Chats genutzt, sofern beim ausgewaehlten Konfigurationseintrag kein eigenes Icon hinterlegt ist.</p>';
        $html .= '      </div>';
        $html .= '      <div class="wpcgpt-theme-grid">';
        $html .= '        <p><label for="wpcgpt-theme-font-family">Schriftfamilie</label><br /><select id="wpcgpt-theme-font-family" style="width:100%;">' . $fontOptionsHtml . '</select></p>';
        $html .= '        <p><label for="wpcgpt-theme-font-size">Basisschriftgroesse</label><br /><input id="wpcgpt-theme-font-size" type="text" placeholder="15px" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-text">Textfarbe</label><br /><input id="wpcgpt-theme-color-text" type="color" value="#1f2933" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-muted">Neben-/Hinweistext</label><br /><input id="wpcgpt-theme-color-muted" type="color" value="#5f6b76" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-background">Seitenhintergrund</label><br /><input id="wpcgpt-theme-color-background" type="color" value="#f3f6fb" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-surface">Panel-Hintergrund</label><br /><input id="wpcgpt-theme-color-surface" type="color" value="#ffffff" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-border">Rahmenfarbe</label><br /><input id="wpcgpt-theme-color-border" type="color" value="#cfd8e3" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-accent">Akzentfarbe (Buttons/Links)</label><br /><input id="wpcgpt-theme-color-accent" type="color" value="#0a58ca" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-accent-text">Akzent-Textfarbe</label><br /><input id="wpcgpt-theme-color-accent-text" type="color" value="#ffffff" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-success">Statusfarbe Erfolg</label><br /><input id="wpcgpt-theme-color-success" type="color" value="#2d6a4f" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-error">Statusfarbe Fehler</label><br /><input id="wpcgpt-theme-color-error" type="color" value="#b00020" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-chat-window">Chatfenster-Hintergrund</label><br /><input id="wpcgpt-theme-color-chat-window" type="color" value="#4c5f7d" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-user-bubble">Bubble Benutzer</label><br /><input id="wpcgpt-theme-color-user-bubble" type="color" value="#e7f0fb" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-assistant-bubble">Bubble Agent</label><br /><input id="wpcgpt-theme-color-assistant-bubble" type="color" value="#cbe3f8" style="width:100%;" /></p>';
        $html .= '        <p><label for="wpcgpt-theme-color-assistant-avatar-bg">Avatar-Hintergrund Agent</label><br /><input id="wpcgpt-theme-color-assistant-avatar-bg" type="color" value="#f3c64b" style="width:100%;" /></p>';
        $html .= '      </div>';
        $html .= '    </section>';
        $html .= '    <section id="wpcgpt-settings-tab-logging-debug" class="wpcgpt-settings-tab-panel" data-tab-panel="logging-debug" role="tabpanel" aria-labelledby="wpcgpt-tab-logging-debug" hidden>';
        $html .= '      <h3>Logging &amp; Debug</h3>';
        $html .= '      <p><label><input id="wpcgpt-store-request-enabled" type="checkbox" /> OpenAI-Requests speichern (<code>store_request</code>)</label><br />';
        $html .= '      <span class="description">Steuert, ob Requests bei OpenAI zur Speicherung freigegeben werden.</span></p>';
        $html .= '    </section>';
        $html .= '    <p><button type="submit">Einstellungen speichern</button></p>';
        $html .= '  </form>';
        $html .= '  <p id="wpcgpt-settings-status" aria-live="polite"></p>';
        $html .= '</div>';

        return $html;
    }

    private function encodeConfigurationEntries(): string
    {
        $settingsService = new SettingsService();
        $encoded = wp_json_encode($settingsService->getConfigurationEntries());

        return is_string($encoded) ? $encoded : '[]';
    }

    private function encodeRoomAttributes(): string
    {
        $settingsService = new SettingsService();
        $encoded = wp_json_encode($settingsService->getRoomAttributes());

        return is_string($encoded) ? $encoded : '[]';
    }

    private function getFrontendUiConfig(): array
    {
        $settingsService = new SettingsService();
        $runtime = $settingsService->getRuntimeSettings();

        return array(
            'assistant_icon_url' => esc_url_raw((string) ($runtime['assistant_icon_url'] ?? '')),
            'theme' => $settingsService->getUiThemeSettings(),
        );
    }

    /**
     * @param array<string, string> $theme
     */
    private function buildSizingStyle(array $atts, string $themeStyle = ''): string
    {
        $width = trim((string) ($atts['width'] ?? ''));
        $maxWidth = trim((string) ($atts['max_width'] ?? ''));
        $minWidth = trim((string) ($atts['min_width'] ?? ''));

        if ($width === '') {
            $width = '100%';
        }
        if ($maxWidth === '') {
            $maxWidth = $width;
        }
        if ($minWidth === '') {
            $minWidth = '0';
        }

        $parts = array(
            'width:' . $width,
            'max-width:' . $maxWidth,
            'min-width:' . $minWidth,
        );

        if ($themeStyle !== '') {
            $parts[] = $themeStyle;
        }

        $parts[] = 'box-sizing:border-box';
        $parts[] = 'display:block';

        return implode(';', $parts);
    }

    private function buildThemeStyleAttribute(array $theme): string
    {
        $map = array(
            'font_family' => '--wpcgpt-font-family',
            'font_size' => '--wpcgpt-font-size',
            'color_text' => '--wpcgpt-color-text',
            'color_muted' => '--wpcgpt-color-muted',
            'color_background' => '--wpcgpt-color-background',
            'color_surface' => '--wpcgpt-color-surface',
            'color_border' => '--wpcgpt-color-border',
            'color_accent' => '--wpcgpt-color-accent',
            'color_accent_text' => '--wpcgpt-color-accent-text',
            'color_success' => '--wpcgpt-color-success',
            'color_error' => '--wpcgpt-color-error',
            'color_chat_window' => '--wpcgpt-color-chat-window',
            'color_user_bubble' => '--wpcgpt-color-user-bubble',
            'color_assistant_bubble' => '--wpcgpt-color-assistant-bubble',
            'color_assistant_avatar_bg' => '--wpcgpt-color-assistant-avatar-bg',
        );

        $parts = array();
        foreach ($map as $key => $cssVar) {
            $value = isset($theme[$key]) ? trim((string) $theme[$key]) : '';
            if ($value === '') {
                continue;
            }

            $parts[] = $cssVar . ':' . $value;
        }

        return implode(';', $parts);
    }

    private function resolvePageUrl(string $target): string
    {
        $target = trim($target);
        if ($target === '') {
            return '';
        }

        if (ctype_digit($target)) {
            $url = get_permalink((int) $target);
            return $url ? esc_url_raw($url) : '';
        }

        if (filter_var($target, FILTER_VALIDATE_URL)) {
            return esc_url_raw($target);
        }

        $path = trim($target, "/ \t\n\r\0\x0B");

        if ($path !== '') {
            $page = get_page_by_path($path, OBJECT, 'page');
            if ($page && isset($page->ID)) {
                $url = get_permalink((int) $page->ID);
                if ($url) {
                    return esc_url_raw($url);
                }
            }
        }

        if ($target[0] !== '/') {
            $target = '/' . $target;
        }

        return esc_url_raw(home_url($target));
    }
}
