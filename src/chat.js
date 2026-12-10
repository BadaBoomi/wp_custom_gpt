import MarkdownIt from 'markdown-it';
import DOMPurify from 'dompurify';
(function () {
    var root = document.getElementById('wpcgpt-chat-app');
    if (!root || typeof WPCGPT_CHAT_CONFIG === 'undefined') {
        return;
    }

    // Verhindern, dass das Skript mehrfach wirkt
    if (root.__wpcgptChatInitialized) {
        return;
    }
    root.__wpcgptChatInitialized = true;

    var markdown = new MarkdownIt({
        html: false,
        breaks: true,
        linkify: true,
        typographer: true
    });

    function renderMarkdown(contentText) {
        if (!contentText || !contentText.trim()) {
            return '';
        }

        var rawHtml = markdown.render(contentText);

        return DOMPurify.sanitize(rawHtml, {
            USE_PROFILES: {
                html: true
            }
        });
    }

    var USER_AVATAR_SVG =
        '<svg viewBox="0 0 40 40" width="40" height="40" focusable="false">' +
        '<circle cx="20" cy="15" r="6.5" fill="#7d8ea6"></circle>' +
        '<path d="M8 33c0-6.2 5.4-10.5 12-10.5S32 26.8 32 33z" fill="#7d8ea6"></path>' +
        '</svg>';

    var ASSISTANT_AVATAR_SVG =
        '<svg viewBox="0 0 40 40" width="40" height="40" focusable="false">' +
        '<rect x="9" y="11" width="22" height="19" rx="5" fill="#33404f"></rect>' +
        '<circle cx="15.5" cy="19" r="3.2" fill="#ffffff"></circle>' +
        '<circle cx="24.5" cy="19" r="3.2" fill="#ffffff"></circle>' +
        '<rect x="14" y="25" width="12" height="2.4" rx="1.2" fill="#ffffff"></rect>' +
        '</svg>';

    var messageOutput = document.getElementById('wpcgpt-message-output');
    var statusEl = document.getElementById('wpcgpt-status');
    var actionButtonsEl = document.getElementById('wpcgpt-action-buttons');
    var sendMessageBtn = document.getElementById('wpcgpt-send-message');
    var exportPdfBtn = document.getElementById('wpcgpt-export-pdf');
    var backChatsLink = document.getElementById('wpcgpt-back-chats');
    var messageInput = document.getElementById('wpcgpt-message-input');
    var roomLabelEl = document.getElementById('wpcgpt-room-label');

    var chatId = parseInt(root.getAttribute('data-chat-id') || '0', 10);
    var roomId = parseInt(root.getAttribute('data-room-id') || '0', 10);
    var chatsPage = root.getAttribute('data-chats-page') || '';
    var assistantIconUrl = String(root.getAttribute('data-assistant-icon-url') || '').trim();
    var transientMode = String(root.getAttribute('data-transient-mode') || '0') === '1';
    var transientConfigId = parseInt(root.getAttribute('data-transient-config-id') || '0', 10);
    var transientPrompt = String(root.getAttribute('data-transient-prompt') || '').trim();
    var lastMessageCount = 0;
    var shouldStickToBottom = true;
    var transientMessages = [];
    var chatInputLocked = false;

    function setStatus(message, isError) {
        statusEl.textContent = message;
        statusEl.style.color = isError ? 'var(--wpcgpt-color-error)' : 'var(--wpcgpt-color-success)';
    }

    function lockChatInput(message) {
        chatInputLocked = true;
        if (messageInput) {
            messageInput.disabled = true;
        }
        if (sendMessageBtn) {
            sendMessageBtn.disabled = true;
        }
        if (message) {
            setStatus(message, true);
        }
    }

    function request(path, options) {
        var requestOptions = Object.assign(
            {
                headers: {
                    'Content-Type': 'application/json',
                    'X-WP-Nonce': WPCGPT_CHAT_CONFIG.nonce,
                },
            },
            options || {}
        );

        return fetch(WPCGPT_CHAT_CONFIG.restBase + path, requestOptions).then(function (response) {
            return response.json().then(function (body) {
                if (!response.ok) {
                    var error = new Error((body && body.message) || 'Anfrage fehlgeschlagen.');
                    error.code = body && body.code ? String(body.code) : '';
                    throw error;
                }
                return body;
            });
        });
    }

    function parseCustomAttributes(rawValue) {
        if (!rawValue) {
            return {};
        }

        if (typeof rawValue === 'object') {
            return rawValue;
        }

        if (typeof rawValue !== 'string') {
            return {};
        }

        try {
            var parsed = JSON.parse(rawValue);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (error) {
            return {};
        }
    }

    function getConfiguredRoomAttributes() {
        var raw = [];
        try {
            var rootValue = JSON.parse(root.getAttribute('data-room-attributes') || '[]');
            if (Array.isArray(rootValue)) {
                raw = rootValue;
            }
        } catch (error) {
            raw = [];
        }

        var result = [];
        var seen = {};
        (raw || []).forEach(function (entry) {
            var name = String(entry || '').trim().toLowerCase();
            name = name.replace(/[^a-z0-9 _\-]/g, '').trim();
            if (!name || seen[name]) {
                return;
            }
            seen[name] = true;
            result.push(name);
        });

        return result;
    }

    function formatRoomDisplayName(room) {
        var baseName = String((room && room.name) || '').trim();
        var attrs = parseCustomAttributes(room && room.custom_attributes);
        var configured = getConfiguredRoomAttributes();
        var keyMap = {};
        Object.keys(attrs).forEach(function (key) {
            var cleanKey = String(key || '').trim();
            if (!cleanKey) {
                return;
            }
            keyMap[cleanKey.toLowerCase()] = { key: cleanKey, value: String(attrs[key] || '').trim() };
        });

        var attrItems = configured
            .map(function (name) {
                var match = keyMap[name.toLowerCase()];
                if (!match || !match.value) {
                    return '';
                }
                return match.key + ': ' + match.value;
            })
            .filter(function (entry) {
                return entry !== '';
            });

        if (attrItems.length === 0) {
            return baseName;
        }

        return baseName + ' (' + attrItems.join(', ') + ')';
    }

    function extractInlineResponseButtons(text) {
        var pattern = /\[\[buttons:\s*([\s\S]*?)\]\](?!\])/gi;
        var match;
        var lastBody = '';

        while ((match = pattern.exec(text)) !== null) {
            lastBody = match[1] || '';
        }

        if (!lastBody) {
            return {
                cleanedText: text,
                buttons: [],
            };
        }

        var entryPattern = /\[\s*([^|\]]+?)\s*\|\s*([^\]]*?)\s*\]/g;
        var buttons = [];
        var entry;
        while ((entry = entryPattern.exec(lastBody)) !== null) {
            var label = (entry[1] || '').trim();
            var content = (entry[2] || '').trim();
            if (label && content) {
                buttons.push({ label: label, content: content });
            }
        }

        var cleanedText = text.replace(pattern, '').replace(/\n{3,}/g, '\n\n').trim();

        return {
            cleanedText: cleanedText,
            buttons: buttons,
        };
    }

    function stripSetDirectives(text) {
        var cleaned = text.replace(/\[set\|[^|\]\r\n]+\|[^\]\r\n]*\]/gi, '');
        return cleaned.replace(/\n{3,}/g, '\n\n').trim();
    }

    function normalizeEscapedLineBreaks(text) {
        if (typeof text !== 'string') {
            return '';
        }

        return text
            .replace(/\\r\\n/g, '\n')
            .replace(/\\n/g, '\n')
            .replace(/\\r/g, '\n')
            .replace(/W&amp;W/g, 'W&W');
    }

    function renderActionButtons(buttons) {
        if (!actionButtonsEl) {
            return;
        }

        actionButtonsEl.innerHTML = '';

        if (!buttons.length) {
            return;
        }

        buttons.forEach(function (button) {
            var el = document.createElement('button');
            el.type = 'button';
            el.textContent = button.label;
            el.style.border = '1px solid var(--wpcgpt-color-accent)';
            el.style.background = 'var(--wpcgpt-color-surface)';
            el.style.color = 'var(--wpcgpt-color-accent)';
            el.style.borderRadius = '14px';
            el.style.padding = '4px 10px';
            el.style.cursor = 'pointer';
            el.addEventListener('click', function () {
                messageInput.value = button.content;
                messageInput.focus();
            });
            actionButtonsEl.appendChild(el);
        });
    }

    function formatMessageTime(rawValue) {
        var value = String(rawValue || '').trim();
        if (!value) {
            return '';
        }

        var normalized = value.replace(' ', 'T');
        if (!/(Z|[+-]\d{2}:?\d{2})$/.test(normalized)) {
            normalized += 'Z';
        }

        var date = new Date(normalized);
        if (isNaN(date.getTime())) {
            return '';
        }

        var hours = String(date.getHours()).padStart(2, '0');
        var minutes = String(date.getMinutes()).padStart(2, '0');

        return hours + ':' + minutes;
    }

    function createMessageRow(role, contentHtml, timeText, isPending) {
        var row = document.createElement('div');
        row.className = 'wpcgpt-chat-row wpcgpt-chat-row--' + (role === 'assistant' ? 'assistant' : 'user');
        if (isPending) {
            row.className += ' wpcgpt-chat-row--pending';
        }

        var avatar = document.createElement('div');
        avatar.className = 'wpcgpt-chat-avatar';
        avatar.setAttribute('aria-hidden', 'true');

        if (role === 'assistant' && assistantIconUrl) {
            var assistantIconImg = document.createElement('img');
            assistantIconImg.className = 'wpcgpt-chat-avatar-image';
            assistantIconImg.src = assistantIconUrl;
            assistantIconImg.alt = '';
            avatar.appendChild(assistantIconImg);
        } else {
            avatar.innerHTML = role === 'assistant' ? ASSISTANT_AVATAR_SVG : USER_AVATAR_SVG;
        }

        var bubble = document.createElement('div');
        bubble.className = 'wpcgpt-chat-bubble';

        var text = document.createElement('div');
        text.className = 'wpcgpt-chat-text';
        text.innerHTML = contentHtml;
        // text.textContent = contentHtml;
        bubble.appendChild(text);

        if (timeText) {
            var time = document.createElement('div');
            time.className = 'wpcgpt-chat-time';
            time.textContent = timeText;
            bubble.appendChild(time);
        }

        row.appendChild(avatar);
        row.appendChild(bubble);

        return row;
    }

    function isNearBottom() {
        var threshold = 16;
        return messageOutput.scrollHeight - messageOutput.scrollTop - messageOutput.clientHeight <= threshold;
    }

    function renderMessages(messages) {
        var hasNewMessages = messages.length > lastMessageCount;
        var shouldAutoScroll = hasNewMessages && shouldStickToBottom;
        var latestAssistantButtons = [];

        messageOutput.innerHTML = '';

        if (!messages.length) {
            var empty = document.createElement('div');
            empty.className = 'wpcgpt-chat-empty';
            empty.textContent = 'Noch keine Nachrichten.';
            messageOutput.appendChild(empty);
            renderActionButtons([]);
            lastMessageCount = 0;
            shouldStickToBottom = true;
            return;
        }

        messages.forEach(function (message) {
            var contentText = message.content || '';
            if (message.role === 'assistant') {
                contentText = normalizeEscapedLineBreaks(contentText);
                var extracted = extractInlineResponseButtons(contentText);
                contentText = extracted.cleanedText;
                if (extracted.buttons.length > 0) {
                    latestAssistantButtons = extracted.buttons;
                }
            }

            contentText = stripSetDirectives(contentText);


            if (!contentText.trim()) {
                return;
            }

            var contentHtml = renderMarkdown(contentText);

            messageOutput.appendChild(
                createMessageRow(message.role, contentHtml, formatMessageTime(message.created_at), false)
            );
        });

        renderActionButtons(latestAssistantButtons);

        if (shouldAutoScroll) {
            messageOutput.scrollTop = messageOutput.scrollHeight;
        }

        lastMessageCount = messages.length;
    }

    function appendPendingUserMessage(contentText) {
        if (!messageOutput) {
            return;
        }

        var row = createMessageRow('user', renderMarkdown(contentText), formatMessageTime(new Date().toISOString()), true);
        row.setAttribute('data-pending-user-message', '1');
        messageOutput.appendChild(row);
        messageOutput.scrollTop = messageOutput.scrollHeight;
    }

    function prefillConfigurationPrompt() {
        return Promise.resolve();
    }

    function loadMessages() {
        if (transientMode) {
            renderMessages(transientMessages);
            setStatus('Transient-Verlauf bereit.', false);
            return Promise.resolve(transientMessages);
        }

        if (!chatInputLocked) {
            setStatus('Nachrichten werden geladen...', false);
        }
        return request('/chats/' + chatId + '/messages?limit=150', { method: 'GET' })
            .then(function (messages) {
                renderMessages(messages);
                if (!chatInputLocked) {
                    setStatus('Nachrichten geladen.', false);
                }
                return messages;
            })
            .catch(function (error) {
                if (!chatInputLocked) {
                    setStatus(error.message, true);
                }
                return [];
            });
    }

    function loadRoomLabel() {
        if (transientMode) {
            return;
        }

        if (!roomLabelEl || !roomId) {
            return;
        }

        request('/rooms/' + roomId, { method: 'GET' })
            .then(function (room) {
                if (room && room.name) {
                    roomLabelEl.textContent = 'Raum: ' + formatRoomDisplayName(room);
                    return;
                }

                roomLabelEl.textContent = 'Raum: #' + String(roomId);
            })
            .catch(function () {
                roomLabelEl.textContent = 'Raum: #' + String(roomId);
            });
    }

    function loadChatFlowState() {
        if (transientMode) {
            return;
        }

        request('/chats/' + chatId, { method: 'GET' })
            .then(function (chat) {
                if (chat && chat.flow_ai_fallback_blocked) {
                    lockChatInput('Der Flow ist beendet oder abgebrochen. Der AI-Fallback ist deaktiviert; in diesem Chat sind keine weiteren Nachrichten möglich.');
                }
            })
            .catch(function (error) {
                setStatus(error.message, true);
            });
    }

    function exportChatAsPdf() {
        var printWindow = window.open('', '_blank');
        if (!printWindow) {
            setStatus('Der PDF-Export wurde vom Browser blockiert.', true);
            return;
        }

        exportPdfBtn.disabled = true;
        setStatus('Chatverlauf wird für den PDF-Export vorbereitet...', false);

        var chatTitle = String(root.getAttribute('data-chat-title') || '').trim();
        if (!chatTitle) {
            chatTitle = transientMode ? 'Transient Mode' : 'Chat ' + String(chatId);
        }
        var chatLabel = 'Chat: ' + chatTitle;
        var escapedFooterLabel = chatLabel
            .replace(/\\/g, '\\\\')
            .replace(/"/g, '\\"')
            .replace(/[\r\n\f]/g, ' ');

        var messagesPromise = transientMode
            ? Promise.resolve(transientMessages)
            : request('/chats/' + chatId + '/messages/export', { method: 'GET' });

        messagesPromise
            .then(function (messages) {
                var printDocument = printWindow.document;
                printDocument.open();
                printDocument.write('<!doctype html><html><head><meta charset="utf-8"><title></title></head><body></body></html>');
                printDocument.close();
                printDocument.title = chatLabel;

                var style = printDocument.createElement('style');
                style.textContent = '@page{margin:18mm;@bottom-left{content:"' + escapedFooterLabel + '";color:#5f6b76;font:9pt Arial,sans-serif}}body{font:12pt/1.45 Arial,sans-serif;color:#1f2933;margin:0}header{border-bottom:1px solid #cfd8e3;margin-bottom:14px;padding-bottom:8px}h1{font-size:20pt;margin:0 0 4px}header p{color:#5f6b76;margin:0}.message{border:1px solid #cfd8e3;border-radius:6px;margin:0 0 12px;padding:10px 12px}.message--assistant{background:#f2f6fa}.message__meta{color:#5f6b76;display:flex;font-size:9pt;justify-content:space-between;margin-bottom:6px}.message__content p{margin:0 0 8px}.message__content p:last-child{margin-bottom:0}.message__content pre{background:#f3f6fb;overflow-wrap:anywhere;padding:8px;white-space:pre-wrap}.message__content table{border-collapse:collapse;max-width:100%}.message__content th,.message__content td{border:1px solid #cfd8e3;padding:4px 6px}.message__content img{max-width:100%}';
                printDocument.head.appendChild(style);

                var header = printDocument.createElement('header');
                var title = printDocument.createElement('h1');
                title.textContent = chatLabel;
                header.appendChild(title);
                if (roomLabelEl && roomLabelEl.textContent.trim()) {
                    var roomLabel = printDocument.createElement('p');
                    roomLabel.textContent = roomLabelEl.textContent.trim();
                    header.appendChild(roomLabel);
                }
                printDocument.body.appendChild(header);

                if (!messages.length) {
                    var empty = printDocument.createElement('p');
                    empty.textContent = 'Noch keine Nachrichten.';
                    printDocument.body.appendChild(empty);
                }

                messages.forEach(function (message) {
                    var contentText = message.content || '';
                    if (message.role === 'assistant') {
                        contentText = normalizeEscapedLineBreaks(contentText);
                        contentText = extractInlineResponseButtons(contentText).cleanedText;
                    }
                    contentText = stripSetDirectives(contentText);
                    if (!contentText.trim()) {
                        return;
                    }

                    var article = printDocument.createElement('article');
                    article.className = 'message message--' + (message.role === 'assistant' ? 'assistant' : 'user');
                    var meta = printDocument.createElement('div');
                    meta.className = 'message__meta';
                    var role = printDocument.createElement('strong');
                    role.textContent = message.role === 'assistant' ? 'Assistent' : 'Du';
                    meta.appendChild(role);
                    var timeText = formatMessageTime(message.created_at);
                    if (timeText) {
                        var time = printDocument.createElement('time');
                        time.textContent = timeText;
                        meta.appendChild(time);
                    }
                    article.appendChild(meta);

                    var content = printDocument.createElement('div');
                    content.className = 'message__content';
                    content.innerHTML = renderMarkdown(contentText);
                    article.appendChild(content);
                    printDocument.body.appendChild(article);
                });

                printWindow.focus();
                window.setTimeout(function () {
                    printWindow.print();
                }, 250);
                setStatus('PDF-Export bereit.', false);
            })
            .catch(function (error) {
                printWindow.close();
                setStatus(error.message, true);
            })
            .finally(function () {
                exportPdfBtn.disabled = false;
            });
    }

    function goBackToChats(event) {
        if (transientMode) {
            return;
        }

        event.preventDefault();

        if (!chatsPage) {
            setStatus('chats_page fehlt im Shortcode.', true);
            return;
        }

        var separator = chatsPage.indexOf('?') >= 0 ? '&' : '?';
        window.location.href = chatsPage + separator + 'room_id=' + encodeURIComponent(String(roomId));
    }

    if (messageInput) {
        messageInput.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                sendMessageBtn.click();
            }
        });
    }

    sendMessageBtn.addEventListener('click', function () {
        if (chatInputLocked) {
            return;
        }

        var message = (messageInput.value || '').trim();
        if (!message) {
            setStatus('Bitte eine Nachricht eingeben.', true);
            return;
        }

        if (sendMessageBtn) {
            sendMessageBtn.disabled = true;
        }

        appendPendingUserMessage(message);
        setStatus('Nachricht wird gesendet...', false);

        if (transientMode) {
            var historyBeforeSend = transientMessages.slice();

            request('/transient/send', {
                method: 'POST',
                body: JSON.stringify({
                    config_id: transientConfigId,
                    message: message,
                    history: historyBeforeSend,
                }),
            })
                .then(function (response) {
                    var assistant = response && response.assistant_message ? response.assistant_message : null;
                    if (!assistant || !assistant.content) {
                        throw new Error('Es wurde keine Assistenten-Antwort geliefert.');
                    }

                    transientMessages = historyBeforeSend.concat([
                        {
                            role: 'user',
                            content: message,
                            created_at: new Date().toISOString(),
                        },
                        {
                            role: 'assistant',
                            content: String(assistant.content || ''),
                            created_at: String(assistant.created_at || new Date().toISOString()),
                        },
                    ]);

                    messageInput.value = '';
                    renderMessages(transientMessages);
                    setStatus('Antwort wurde erzeugt.', false);
                })
                .catch(function (error) {
                    setStatus(error.message, true);
                    renderMessages(historyBeforeSend);
                })
                .finally(function () {
                    if (sendMessageBtn) {
                        sendMessageBtn.disabled = false;
                    }
                });

            return;
        }

        request('/chats/' + chatId + '/send', {
            method: 'POST',
            body: JSON.stringify({ message: message }),
        })
            .then(function () {
                messageInput.value = '';
                setStatus('Antwort wurde gespeichert.', false);
                loadMessages();
            })
            .catch(function (error) {
                loadMessages().then(function () {
                    if (error.code === 'flow_ai_fallback_disabled') {
                        lockChatInput(error.message);
                        return;
                    }
                    setStatus(error.message, true);
                });
            })
            .finally(function () {
                if (sendMessageBtn && !chatInputLocked) {
                    sendMessageBtn.disabled = false;
                }
            });
    });

    backChatsLink.addEventListener('click', goBackToChats);
    exportPdfBtn.addEventListener('click', exportChatAsPdf);
    messageOutput.addEventListener('scroll', function () {
        shouldStickToBottom = isNearBottom();
    });

    loadRoomLabel();
    loadChatFlowState();
    loadMessages().then(function (messages) {
        if (!messages.length) {
            prefillConfigurationPrompt();
        }
    });
})();
