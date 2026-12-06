<?php

namespace WpCustomGpt\Services;

use WP_Error;

class OpenAiService
{
    private const API_BASE = 'https://api.openai.com/v1';

    private SettingsService $settingsService;
    private ?\WpCustomGpt\Services\VolumeLimitService $volumeLimitService = null;

    public function __construct(SettingsService $settingsService)
    {
        $this->settingsService = $settingsService;
    }

    public function setVolumeLimitService(\WpCustomGpt\Services\VolumeLimitService $volumeLimitService): void
    {
        $this->volumeLimitService = $volumeLimitService;
    }

    public function createAssistantReply(array $messages, array $configuration = array(), array $requestContext = array()): array|WP_Error
    {
        $runtime = $this->settingsService->getRuntimeSettings();
        $apiKey = (string) ($runtime['api_key'] ?? '');
        $userId = isset($requestContext['user_id']) ? max(0, (int) $requestContext['user_id']) : 0;

        if ($apiKey === '') {
            return new WP_Error('missing_api_key', 'OpenAI API-Key ist nicht konfiguriert.', array('status' => 400));
        }

        if ($this->volumeLimitService !== null && $userId > 0) {
            $canUse = $this->volumeLimitService->canUseOpenAiForUser($userId);
            if (is_wp_error($canUse)) {
                return $canUse;
            }
        }

        $input = $this->mapMessagesToInput($messages);



        $normalizedAttributes = $this->normalizeAttributesForContext(
            isset($requestContext['room_attributes']) && is_array($requestContext['room_attributes'])
                ? $requestContext['room_attributes']
                : array()
        );
        $contextMessage = $this->buildAttributesContextMessage($normalizedAttributes);
        // Kontext als Präfix in die erste USER-Message einfügen (statt als system-Message)
        if ($contextMessage !== '') {
            $input = $this->prependContextPrefixToFirstUserMessage($input, $contextMessage . "\n\n");
        }

        // Präfix zur ersten User-Nachricht hinzufügen (Ziel: "Im Kontext Hugo - ...")
        $input = $this->prependContextPrefixToFirstUserMessage($input, '');

        $payload = array(
            'input' => $input,
        );

        $conversationId = isset($requestContext['conversation_id']) ? trim((string) $requestContext['conversation_id']) : '';
        if ($conversationId !== '') {
            $payload['conversation'] = $conversationId;
        }

        $metadata = $this->buildRequestMetadata($requestContext, $normalizedAttributes);
        if (!empty($metadata)) {
            $payload['metadata'] = $metadata;
        }

        $agentPrompt = trim((string) ($configuration['agent_prompt'] ?? ''));
        $vectorStoreId = trim((string) ($configuration['vector_store_id'] ?? ''));
        $model = trim((string) ($configuration['model'] ?? ''));
        if ($agentPrompt !== '') {
            $payload['instructions'] = $agentPrompt;
        }

        $payload['model'] = $model !== '' ? $model : 'gpt-4.1-mini';
        $payload['store'] = !empty($runtime['store_request']);

        if ($vectorStoreId !== '') {
            $payload['tools'] = array(
                array(
                    'type' => 'file_search',
                    'vector_store_ids' => array($vectorStoreId),
                ),
            );
        }

        $body = $this->requestResponsesApi($payload);
        if (is_wp_error($body)) {
            return $body;
        }

        if ($this->volumeLimitService !== null && $userId > 0) {
            $this->volumeLimitService->recordUsageFromOpenAiResponse($userId, $body);
        }

        $assistantText = $this->extractAssistantText($body);
        if ($assistantText === '') {
            return new WP_Error('openai_empty_response', 'OpenAI hat keinen Assistenten-Text zurückgegeben.', array('status' => 502));
        }

        return array(
            'assistant_text' => $assistantText,
            'raw' => $body,
        );
    }

    /**
     * Fügt zur ersten User-Nachricht im Input-Array einen Präfix hinzu.
     */
    private function prependContextPrefixToFirstUserMessage(array $input, string $prefix): array
    {
        foreach ($input as $i => $msg) {
            if ($msg['role'] === 'user') {
                $input[$i]['content'] = $prefix . $msg['content'];
                break;
            }
        }
        return $input;
    }

    private function mapMessagesToInput(array $messages): array
    {
        $input = array();

        foreach ($messages as $message) {
            $role = isset($message['role']) ? (string) $message['role'] : 'user';
            $content = isset($message['content']) ? trim((string) $message['content']) : '';

            if ($content === '') {
                continue;
            }

            $input[] = array(
                'role' => $role,
                'content' => $content,
            );
        }

        return $input;
    }

    private function normalizeAttributesForContext(array $attributes): array
    {
        $normalized = array();

        foreach ($attributes as $key => $value) {
            $cleanKey = trim(sanitize_text_field((string) $key));
            $cleanValue = trim(sanitize_text_field((string) $value));

            if ($cleanKey === '' || $cleanValue === '') {
                continue;
            }

            $normalized[substr($cleanKey, 0, 80)] = substr($cleanValue, 0, 200);
        }

        uksort($normalized, 'strnatcasecmp');
        return $normalized;
    }

    private function buildAttributesContextMessage(array $attributes): string
    {
        if (empty($attributes)) {
            return '';
        }

        $lines = array('Beantworte die Anfrage im folgenden Kontext:');
        foreach ($attributes as $key => $value) {
            $lines[] = $key . ': ' . $value;
        }

        return implode("\n", $lines);
    }

    private function buildRequestMetadata(array $requestContext, array $normalizedAttributes): array
    {
        $metadata = array();

        $chatId = isset($requestContext['chat_id']) ? (int) $requestContext['chat_id'] : 0;
        if ($chatId > 0) {
            $metadata['chat_id'] = (string) $chatId;
        }

        $roomId = isset($requestContext['room_id']) ? (int) $requestContext['room_id'] : 0;
        if ($roomId > 0) {
            $metadata['room_id'] = (string) $roomId;
        }

        if (!empty($normalizedAttributes)) {
            $encodedAttributes = wp_json_encode($normalizedAttributes);
            if (is_string($encodedAttributes) && $encodedAttributes !== '') {
                $metadata['room_attributes'] = $encodedAttributes;
            }
        }

        return $metadata;
    }

    private function requestResponsesApi(array $payload): array|WP_Error
    {
        $runtime = $this->settingsService->getRuntimeSettings();
        $apiKey = (string) ($runtime['api_key'] ?? '');
        $debugEnabled = !empty($runtime['openai_debug_enabled']);

        if ($apiKey === '') {
            return new WP_Error('missing_api_key', 'OpenAI API-Key ist nicht konfiguriert.', array('status' => 400));
        }

        $headers = array(
            'Authorization' => 'Bearer ' . $apiKey,
            'Content-Type' => 'application/json',
        );

        if ($debugEnabled) {
            $this->logOpenAiDebug('request', array(
                'url' => self::API_BASE . '/responses',
                'headers' => $this->maskHeadersForLogging($headers),
                'payload' => $payload,
            ));
        }

        $response = wp_remote_post(self::API_BASE . '/responses', array(
            'headers' => $headers,
            'body' => wp_json_encode($payload),
            'timeout' => 45,
        ));

        if (is_wp_error($response)) {
            if ($debugEnabled) {
                $this->logOpenAiDebug('transport_error', array(
                    'message' => $response->get_error_message(),
                ));
            }
            return new WP_Error('openai_request_failed', $response->get_error_message(), array('status' => 502));
        }

        $statusCode = (int) wp_remote_retrieve_response_code($response);
        $body = json_decode((string) wp_remote_retrieve_body($response), true);

        if ($debugEnabled) {
            $this->logOpenAiDebug('response', array(
                'status_code' => $statusCode,
                'body' => is_array($body) ? $body : array('raw' => (string) wp_remote_retrieve_body($response)),
            ));
        }

        if ($statusCode >= 400) {
            $message = 'OpenAI-Anfrage fehlgeschlagen.';
            if (is_array($body) && isset($body['error']['message'])) {
                $message = (string) $body['error']['message'];
            }

            return new WP_Error('openai_http_error', $message, array('status' => $statusCode));
        }

        return is_array($body) ? $body : array();
    }

    private function maskHeadersForLogging(array $headers): array
    {
        $masked = $headers;
        foreach ($masked as $key => $value) {
            if (strtolower((string) $key) === 'authorization') {
                $masked[$key] = 'Bearer ***';
            }
        }
        return $masked;
    }

    private function logOpenAiDebug(string $event, array $payload): void
    {
        $encoded = wp_json_encode($payload);
        if (!is_string($encoded)) {
            $encoded = '{"error":"json_encode_failed"}';
        }

        error_log('WPCGPT OpenAI Debug [' . $event . '] ' . $encoded);

        $logPath = $this->getPluginDebugLogPath();
        if ($logPath === '') {
            return;
        }

        $dir = dirname($logPath);
        if (!is_dir($dir)) {
            wp_mkdir_p($dir);
        }

        if (!is_dir($dir) || !is_writable($dir)) {
            return;
        }

        $line = '[' . gmdate('c') . '] WPCGPT OpenAI Debug [' . $event . '] ' . $encoded . PHP_EOL;
        @file_put_contents($logPath, $line, FILE_APPEND | LOCK_EX);
    }

    private function getPluginDebugLogPath(): string
    {
        if (function_exists('wp_upload_dir')) {
            $uploads = wp_upload_dir();
            $baseDir = isset($uploads['basedir']) && is_string($uploads['basedir']) ? trim($uploads['basedir']) : '';
            if ($baseDir !== '') {
                return rtrim($baseDir, '/\\') . '/custom_gpt/openai-debug.log';
            }
        }

        if (defined('WP_CONTENT_DIR')) {
            return rtrim((string) WP_CONTENT_DIR, '/\\') . '/uploads/custom_gpt/openai-debug.log';
        }

        return '';
    }

    private function extractAssistantText($body): string
    {
        if (!is_array($body)) {
            return '';
        }

        if (isset($body['output_text']) && is_string($body['output_text']) && trim($body['output_text']) !== '') {
            return trim($body['output_text']);
        }

        if (!isset($body['output']) || !is_array($body['output'])) {
            return '';
        }

        $chunks = array();

        foreach ($body['output'] as $outputItem) {
            if (!is_array($outputItem) || !isset($outputItem['content']) || !is_array($outputItem['content'])) {
                continue;
            }

            foreach ($outputItem['content'] as $contentItem) {
                if (!is_array($contentItem)) {
                    continue;
                }

                if (isset($contentItem['text']) && is_string($contentItem['text']) && trim($contentItem['text']) !== '') {
                    $chunks[] = trim($contentItem['text']);
                }
            }
        }

        return trim(implode("\n\n", $chunks));
    }
}
