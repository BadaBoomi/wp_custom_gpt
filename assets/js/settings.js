(function () {
    var root = document.getElementById('wpcgpt-settings-app');
    if (!root || typeof WPCGPT_SETTINGS_CONFIG === 'undefined') {
        return;
    }

    var form = document.getElementById('wpcgpt-settings-form');
    var statusEl = document.getElementById('wpcgpt-settings-status');
    var apiKeyInput = document.getElementById('wpcgpt-api-key');
    var transientModeEnabledInput = document.getElementById('wpcgpt-transient-mode-enabled');
    var storeRequestEnabledInput = document.getElementById('wpcgpt-store-request-enabled');
    var apiKeyCurrentEl = document.getElementById('wpcgpt-api-key-current');
    var configurationRowsEl = document.getElementById('wpcgpt-configuration-rows');
    var configurationAddBtn = document.getElementById('wpcgpt-configuration-add');
    var roomAttributeRowsEl = document.getElementById('wpcgpt-room-attribute-rows');
    var roomAttributeAddBtn = document.getElementById('wpcgpt-room-attribute-add');
    var assistantIconIdInput = document.getElementById('wpcgpt-assistant-icon-id');
    var assistantIconPreview = document.getElementById('wpcgpt-assistant-icon-preview');
    var assistantIconUploadBtn = document.getElementById('wpcgpt-assistant-icon-upload');
    var assistantIconRemoveBtn = document.getElementById('wpcgpt-assistant-icon-remove');
    var configurationLogUserFilterEl = document.getElementById('wpcgpt-configuration-log-filter-user');
    var configurationLogFieldFilterEl = document.getElementById('wpcgpt-configuration-log-filter-field');
    var configurationLogDateFromFilterEl = document.getElementById('wpcgpt-configuration-log-filter-date-from');
    var configurationLogDateToFilterEl = document.getElementById('wpcgpt-configuration-log-filter-date-to');
    var configurationLogLoadBtn = document.getElementById('wpcgpt-configuration-log-load');
    var configurationLogRowsEl = document.getElementById('wpcgpt-configuration-log-rows');
    var tabButtons = root.querySelectorAll('.wpcgpt-tab-button');
    var tabPanels = root.querySelectorAll('.wpcgpt-settings-tab-panel');

    var THEME_FIELDS = [
        'font_family',
        'font_size',
        'color_text',
        'color_muted',
        'color_background',
        'color_surface',
        'color_border',
        'color_accent',
        'color_accent_text',
        'color_success',
        'color_error',
        'color_chat_window',
        'color_user_bubble',
        'color_assistant_bubble',
        'color_assistant_avatar_bg',
    ];

    var CONFIGURATION_FIELDS = [
        { key: 'label', type: 'text', placeholder: 'Zweck' },
        { key: 'maxPerRoom', type: 'number', placeholder: '0', min: '0' },
    ];

    function summarizePrompt(prompt) {
        var normalized = String(prompt || '').replace(/\s+/g, ' ').trim();
        if (!normalized) {
            return 'Kein Prompt gepflegt';
        }
        return normalized.length > 120 ? normalized.substring(0, 117) + '...' : normalized;
    }

    function openPromptModal(titleText, initialPrompt, onSave) {
        var overlay = document.createElement('div');
        overlay.style.position = 'fixed';
        overlay.style.inset = '0';
        overlay.style.background = 'rgba(0,0,0,0.5)';
        overlay.style.zIndex = '9999';
        overlay.style.display = 'flex';
        overlay.style.alignItems = 'center';
        overlay.style.justifyContent = 'center';

        var modal = document.createElement('div');
        modal.style.width = 'min(920px, 95vw)';
        modal.style.maxHeight = '90vh';
        modal.style.overflow = 'auto';
        modal.style.background = '#fff';
        modal.style.borderRadius = '6px';
        modal.style.boxShadow = '0 10px 26px rgba(0,0,0,0.2)';
        modal.style.padding = '16px';

        var title = document.createElement('h3');
        title.textContent = String(titleText || 'Prompt bearbeiten');
        title.style.marginTop = '0';
        modal.appendChild(title);

        var textarea = document.createElement('textarea');
        textarea.rows = 16;
        textarea.style.width = '100%';
        textarea.style.boxSizing = 'border-box';
        textarea.value = String(initialPrompt || '');
        modal.appendChild(textarea);

        var footer = document.createElement('div');
        footer.style.display = 'flex';
        footer.style.justifyContent = 'flex-end';
        footer.style.gap = '8px';
        footer.style.marginTop = '12px';

        var cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'button button-secondary';
        cancelBtn.textContent = 'Abbrechen';
        cancelBtn.addEventListener('click', function () {
            if (overlay.parentNode) {
                overlay.parentNode.removeChild(overlay);
            }
        });

        var saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'button button-primary';
        saveBtn.textContent = 'Uebernehmen';
        saveBtn.addEventListener('click', function () {
            onSave(String(textarea.value || ''));
            if (overlay.parentNode) {
                overlay.parentNode.removeChild(overlay);
            }
        });

        footer.appendChild(cancelBtn);
        footer.appendChild(saveBtn);
        modal.appendChild(footer);
        overlay.appendChild(modal);

        overlay.addEventListener('click', function (event) {
            if (event.target === overlay && overlay.parentNode) {
                overlay.parentNode.removeChild(overlay);
            }
        });

        document.body.appendChild(overlay);
        textarea.focus();
    }

    function getRoomAttributeOptions() {
        var attributeNames = [];
        var allowed = [];

        if (Array.isArray(window.WPCGPT_SETTINGS_CONFIG && window.WPCGPT_SETTINGS_CONFIG.roomAttributes)) {
            allowed = window.WPCGPT_SETTINGS_CONFIG.roomAttributes;
        } else if (Array.isArray(window.WPCGPT_SETTINGS_CONFIG && window.WPCGPT_SETTINGS_CONFIG.room_attributes)) {
            allowed = window.WPCGPT_SETTINGS_CONFIG.room_attributes;
        }

        if (!allowed.length && roomAttributeRowsEl) {
            allowed = collectRoomAttributes();
        }

        allowed.forEach(function (attribute) {
            var name = String(attribute || '').trim().toLowerCase();
            name = name.replace(/[^a-z0-9 _\-]/g, '').trim();
            if (name && attributeNames.indexOf(name) === -1) {
                attributeNames.push(name);
            }
        });

        return attributeNames;
    }

    function createAttributeSelect(selectedValues, fieldKey) {
        var wrapper = document.createElement('div');
        wrapper.style.display = 'flex';
        wrapper.style.flexDirection = 'column';
        wrapper.style.gap = '2px';
        wrapper.style.minWidth = '130px';
        wrapper.style.maxWidth = '180px';
        wrapper.setAttribute('data-field', fieldKey);

        var options = getRoomAttributeOptions();
        if (!options.length) {
            var empty = document.createElement('div');
            empty.style.color = '#6b7280';
            empty.style.fontSize = '12px';
            empty.textContent = 'Raum-Attribute fehlen';
            wrapper.appendChild(empty);
            return wrapper;
        }

        var selectedMap = {};
        (selectedValues || []).forEach(function (value) {
            var normalized = String(value || '').trim();
            if (normalized) {
                selectedMap[normalized] = true;
            }
        });

        options.forEach(function (name) {
            var item = document.createElement('label');
            item.style.display = 'flex';
            item.style.alignItems = 'center';
            item.style.gap = '4px';
            item.style.fontSize = '12px';
            item.style.lineHeight = '1.4';
            item.style.whiteSpace = 'nowrap';

            var checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.value = name;
            checkbox.checked = !!selectedMap[name];
            checkbox.style.margin = '0';

            var text = document.createElement('span');
            text.textContent = name;

            item.appendChild(checkbox);
            item.appendChild(text);
            wrapper.appendChild(item);
        });

        return wrapper;
    }

    function collectSelectedValues(selectEl) {
        if (!selectEl) {
            return [];
        }

        var inputs = selectEl.querySelectorAll ? selectEl.querySelectorAll('input[type="checkbox"]') : [];
        if (inputs && inputs.length) {
            var values = [];
            Array.prototype.forEach.call(inputs, function (checkbox) {
                if (checkbox.checked) {
                    var value = String(checkbox.value || '').trim();
                    if (value) {
                        values.push(value);
                    }
                }
            });
            return values;
        }

        if (selectEl.options) {
            var values = [];
            for (var i = 0; i < selectEl.options.length; i += 1) {
                var option = selectEl.options[i];
                if (option.selected) {
                    var value = String(option.value || '').trim();
                    if (value) {
                        values.push(value);
                    }
                }
            }
            return values;
        }

        return [];
    }

    function createRoomAttributeRow(name) {
        var row = document.createElement('div');
        row.style.display = 'flex';
        row.style.alignItems = 'center';
        row.style.gap = '8px';
        row.style.marginBottom = '6px';

        var input = document.createElement('input');
        input.type = 'text';
        input.value = String(name || '');
        input.placeholder = 'z.B. alias';
        input.style.flex = '1';
        input.style.minWidth = '120px';

        var upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.textContent = '↑';
        upBtn.title = 'nach oben';
        upBtn.addEventListener('click', function () {
            if (!roomAttributeRowsEl) {
                return;
            }

            var siblings = Array.prototype.slice.call(roomAttributeRowsEl.children);
            var index = siblings.indexOf(row);
            if (index > 0) {
                roomAttributeRowsEl.insertBefore(row, siblings[index - 1]);
            }
        });

        var downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.textContent = '↓';
        downBtn.title = 'nach unten';
        downBtn.addEventListener('click', function () {
            if (!roomAttributeRowsEl) {
                return;
            }

            var siblings = Array.prototype.slice.call(roomAttributeRowsEl.children);
            var index = siblings.indexOf(row);
            if (index >= 0 && index < siblings.length - 1) {
                roomAttributeRowsEl.insertBefore(row, siblings[index + 1].nextSibling || null);
            }
        });

        var removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.textContent = 'Entfernen';
        removeBtn.addEventListener('click', function () {
            if (row.parentNode) {
                row.parentNode.removeChild(row);
            }
        });

        row.appendChild(input);
        row.appendChild(upBtn);
        row.appendChild(downBtn);
        row.appendChild(removeBtn);
        return row;
    }

    function renderRoomAttributeRows(values) {
        if (!roomAttributeRowsEl) {
            return;
        }

        roomAttributeRowsEl.innerHTML = '';
        (values || []).forEach(function (value) {
            roomAttributeRowsEl.appendChild(createRoomAttributeRow(value));
        });
    }

    function collectRoomAttributes() {
        if (!roomAttributeRowsEl) {
            return [];
        }

        var result = [];
        var seen = {};

        Array.prototype.forEach.call(roomAttributeRowsEl.children, function (row) {
            var input = row.querySelector('input');
            if (!input) {
                return;
            }

            var name = String(input.value || '').trim().toLowerCase();
            name = name.replace(/[^a-z0-9 _\-]/g, '').trim();
            if (!name || seen[name]) {
                return;
            }

            seen[name] = true;
            result.push(name);
        });

        return result;
    }

    function renderIconPreview(container, iconUrl) {
        if (!container) {
            return;
        }

        container.innerHTML = '';

        var cleanUrl = String(iconUrl || '').trim();
        if (!cleanUrl) {
            var empty = document.createElement('span');
            empty.className = 'wpcgpt-icon-preview-empty';
            empty.textContent = 'Kein Icon ausgewaehlt';
            container.appendChild(empty);
            return;
        }

        var image = document.createElement('img');
        image.className = 'wpcgpt-icon-preview-image';
        image.src = cleanUrl;
        image.alt = '';
        container.appendChild(image);
    }

    function openImagePicker(onSelected) {
        if (typeof wp === 'undefined' || !wp.media) {
            setStatus('WordPress Media-Uploader ist nicht verfuegbar.', true);
            return;
        }

        var frame = wp.media({
            title: 'Icon wählen',
            button: {
                text: 'Icon verwenden',
            },
            library: {
                type: 'image',
            },
            multiple: false,
        });

        frame.on('select', function () {
            var selection = frame.state().get('selection');
            if (!selection || selection.length === 0) {
                return;
            }

            var attachment = selection.first().toJSON();
            if (!attachment || !attachment.id) {
                return;
            }

            onSelected({
                id: parseInt(attachment.id, 10) || 0,
                url: String(attachment.url || '').trim(),
            });
        });

        frame.open();
    }

    function createConfigurationRow(entry) {
        var row = document.createElement('tr');
        row.className = 'wpcgpt-configuration-row';
        row.setAttribute('data-config-id', String((entry && entry.id) ? parseInt(entry.id, 10) : 0));

        var idCell = document.createElement('td');
        idCell.style.padding = '4px 6px 4px 0';
        idCell.className = 'wpcgpt-config-id-cell';
        var idValue = parseInt(row.getAttribute('data-config-id') || '0', 10);
        idCell.textContent = idValue > 0 ? String(idValue) : 'Neu';
        row.appendChild(idCell);

        var promptCell = document.createElement('td');
        promptCell.style.padding = '4px 6px 4px 0';

        var promptInput = document.createElement('input');
        promptInput.type = 'hidden';
        promptInput.setAttribute('data-field', 'prompt');
        promptInput.value = entry && entry.prompt !== undefined && entry.prompt !== null ? String(entry.prompt) : '';

        var promptSummary = document.createElement('div');
        promptSummary.style.fontSize = '12px';
        promptSummary.style.maxWidth = '260px';
        promptSummary.style.whiteSpace = 'normal';
        promptSummary.style.wordBreak = 'break-word';
        promptSummary.textContent = summarizePrompt(promptInput.value);

        var promptEditBtn = document.createElement('button');
        promptEditBtn.type = 'button';
        promptEditBtn.className = 'button button-secondary';
        promptEditBtn.style.marginTop = '6px';
        promptEditBtn.textContent = 'Prompt bearbeiten';
        promptEditBtn.addEventListener('click', function () {
            openPromptModal('Prompt bearbeiten', promptInput.value, function (newPrompt) {
                promptInput.value = String(newPrompt || '');
                promptSummary.textContent = summarizePrompt(promptInput.value);
            });
        });

        promptCell.appendChild(promptInput);
        promptCell.appendChild(promptSummary);
        promptCell.appendChild(promptEditBtn);

        var agentPromptCell = document.createElement('td');
        agentPromptCell.style.padding = '4px 6px 4px 0';

        var agentPromptInput = document.createElement('input');
        agentPromptInput.type = 'hidden';
        agentPromptInput.setAttribute('data-field', 'agentPrompt');
        agentPromptInput.value = entry && entry.agentPrompt !== undefined && entry.agentPrompt !== null ? String(entry.agentPrompt) : '';

        var agentPromptSummary = document.createElement('div');
        agentPromptSummary.style.fontSize = '12px';
        agentPromptSummary.style.maxWidth = '260px';
        agentPromptSummary.style.whiteSpace = 'normal';
        agentPromptSummary.style.wordBreak = 'break-word';
        agentPromptSummary.textContent = summarizePrompt(agentPromptInput.value);

        var agentPromptEditBtn = document.createElement('button');
        agentPromptEditBtn.type = 'button';
        agentPromptEditBtn.className = 'button button-secondary';
        agentPromptEditBtn.style.marginTop = '6px';
        agentPromptEditBtn.textContent = 'Agent Prompt bearbeiten';
        agentPromptEditBtn.addEventListener('click', function () {
            openPromptModal('Agent Prompt bearbeiten', agentPromptInput.value, function (newPrompt) {
                agentPromptInput.value = String(newPrompt || '');
                agentPromptSummary.textContent = summarizePrompt(agentPromptInput.value);
            });
        });

        agentPromptCell.appendChild(agentPromptInput);
        agentPromptCell.appendChild(agentPromptSummary);
        agentPromptCell.appendChild(agentPromptEditBtn);

        CONFIGURATION_FIELDS.forEach(function (field) {
            var cell = document.createElement('td');
            cell.style.padding = '4px 6px 4px 0';

            var input = document.createElement('input');
            input.type = field.type || 'text';
            if (field.min !== undefined) {
                input.min = String(field.min);
            }

            input.style.width = '100%';
            input.placeholder = field.placeholder || '';
            input.setAttribute('data-field', field.key);
            var rawValue = entry && entry[field.key] !== undefined && entry[field.key] !== null ? String(entry[field.key]) : '';
            input.value = rawValue;

            cell.appendChild(input);
            row.appendChild(cell);
        });
        row.insertBefore(promptCell, row.children[2] || null);
        row.insertBefore(agentPromptCell, row.children[3] || null);

        var prereqCell = document.createElement('td');
        prereqCell.style.padding = '4px 6px 4px 0';
        var prereqValues = Array.isArray(entry && entry.attrPrereq) ? entry.attrPrereq : [];
        prereqCell.appendChild(createAttributeSelect(prereqValues, 'attrPrereq'));
        row.appendChild(prereqCell);

        var provCell = document.createElement('td');
        provCell.style.padding = '4px 6px 4px 0';
        var provValues = Array.isArray(entry && entry.attrProv) ? entry.attrProv : [];
        provCell.appendChild(createAttributeSelect(provValues, 'attrProv'));
        row.appendChild(provCell);

        var vectorStoreCell = document.createElement('td');
        vectorStoreCell.style.padding = '4px 6px 4px 0';
        var vectorStoreInput = document.createElement('input');
        vectorStoreInput.type = 'text';
        vectorStoreInput.placeholder = 'vs_...';
        vectorStoreInput.style.width = '100%';
        vectorStoreInput.setAttribute('data-field', 'vectorStoreId');
        vectorStoreInput.value = entry && entry.vectorStoreId !== undefined && entry.vectorStoreId !== null ? String(entry.vectorStoreId) : '';
        vectorStoreCell.appendChild(vectorStoreInput);
        row.appendChild(vectorStoreCell);

        var modelCell = document.createElement('td');
        modelCell.style.padding = '4px 6px 4px 0';
        var modelInput = document.createElement('input');
        modelInput.type = 'text';
        modelInput.placeholder = 'gpt-4.1-mini';
        modelInput.style.width = '100%';
        modelInput.setAttribute('data-field', 'model');
        modelInput.value = entry && entry.model !== undefined && entry.model !== null ? String(entry.model) : '';
        modelCell.appendChild(modelInput);
        row.appendChild(modelCell);

        var iconCell = document.createElement('td');
        iconCell.style.padding = '4px 6px 4px 0';

        var iconIdInput = document.createElement('input');
        iconIdInput.type = 'hidden';
        iconIdInput.setAttribute('data-field', 'iconId');
        iconIdInput.value = String((entry && entry.iconId) ? parseInt(entry.iconId, 10) : 0);

        var iconPreview = document.createElement('div');
        iconPreview.className = 'wpcgpt-icon-preview';
        renderIconPreview(iconPreview, entry && entry.iconUrl ? entry.iconUrl : '');

        var iconUploadBtn = document.createElement('button');
        iconUploadBtn.type = 'button';
        iconUploadBtn.textContent = 'Icon wählen';
        iconUploadBtn.addEventListener('click', function () {
            openImagePicker(function (selected) {
                iconIdInput.value = String(selected.id || 0);
                renderIconPreview(iconPreview, selected.url || '');
            });
        });

        var iconRemoveBtn = document.createElement('button');
        iconRemoveBtn.type = 'button';
        iconRemoveBtn.textContent = 'Entfernen';
        iconRemoveBtn.style.marginLeft = '6px';
        iconRemoveBtn.addEventListener('click', function () {
            iconIdInput.value = '0';
            renderIconPreview(iconPreview, '');
        });

        iconCell.appendChild(iconIdInput);
        iconCell.appendChild(iconPreview);
        iconCell.appendChild(iconUploadBtn);
        iconCell.appendChild(iconRemoveBtn);
        row.appendChild(iconCell);

        var actionCell = document.createElement('td');
        actionCell.style.padding = '4px 0';

        var removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.textContent = 'Entfernen';
        removeBtn.addEventListener('click', function () {
            row.parentNode.removeChild(row);
        });

        actionCell.appendChild(removeBtn);
        row.appendChild(actionCell);

        return row;
    }

    function renderConfigurationRows(entries) {
        if (!configurationRowsEl) {
            return;
        }

        configurationRowsEl.innerHTML = '';
        (entries || []).forEach(function (entry) {
            configurationRowsEl.appendChild(createConfigurationRow(entry));
        });
    }

    function collectConfigurationEntries() {
        if (!configurationRowsEl) {
            return [];
        }

        var rows = configurationRowsEl.querySelectorAll('.wpcgpt-configuration-row');
        var entries = [];

        Array.prototype.forEach.call(rows, function (row) {
            var entry = {};
            var hasValue = false;

            var idValue = parseInt(row.getAttribute('data-config-id') || '0', 10);
            entry.id = isNaN(idValue) ? 0 : Math.max(0, idValue);

            var promptInput = row.querySelector('[data-field="prompt"]');
            entry.prompt = promptInput ? promptInput.value.trim() : '';
            if (entry.prompt) {
                hasValue = true;
            }

            var agentPromptInput = row.querySelector('[data-field="agentPrompt"]');
            entry.agentPrompt = agentPromptInput ? agentPromptInput.value.trim() : '';
            if (entry.agentPrompt) {
                hasValue = true;
            }

            CONFIGURATION_FIELDS.forEach(function (field) {
                var input = row.querySelector('[data-field="' + field.key + '"]');
                var value = input ? input.value.trim() : '';
                if (field.type === 'number') {
                    entry[field.key] = parseInt(value || '0', 10) || 0;
                    if (entry[field.key] > 0) {
                        hasValue = true;
                    }
                    return;
                }

                entry[field.key] = value;
                if (value) {
                    hasValue = true;
                }
            });

            var vectorStoreInput = row.querySelector('[data-field="vectorStoreId"]');
            entry.vectorStoreId = vectorStoreInput ? vectorStoreInput.value.trim() : '';
            if (entry.vectorStoreId) {
                hasValue = true;
            }

            var modelInput = row.querySelector('[data-field="model"]');
            entry.model = modelInput ? modelInput.value.trim() : '';
            if (entry.model) {
                hasValue = true;
            }

            entry.attrPrereq = collectSelectedValues(row.querySelector('[data-field="attrPrereq"]'));
            entry.attrProv = collectSelectedValues(row.querySelector('[data-field="attrProv"]'));
            if (entry.attrPrereq.length || entry.attrProv.length) {
                hasValue = true;
            }

            var iconInput = row.querySelector('[data-field="iconId"]');
            var iconId = iconInput ? parseInt(iconInput.value || '0', 10) : 0;
            entry.iconId = isNaN(iconId) ? 0 : Math.max(0, iconId);
            if (entry.iconId > 0) {
                hasValue = true;
            }

            if (hasValue) {
                entries.push(entry);
            }
        });

        return entries;
    }

    function setStatus(message, isError) {
        statusEl.textContent = message;
        statusEl.style.color = isError ? 'var(--wpcgpt-color-error)' : 'var(--wpcgpt-color-success)';
    }

    function toThemeInputId(key) {
        return 'wpcgpt-theme-' + key.replace(/_/g, '-');
    }

    function setActiveTab(tabId) {
        Array.prototype.forEach.call(tabButtons, function (button) {
            var isActive = button.getAttribute('data-tab') === tabId;
            button.classList.toggle('is-active', isActive);
            button.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });

        Array.prototype.forEach.call(tabPanels, function (panel) {
            var isActive = panel.getAttribute('data-tab-panel') === tabId;
            panel.classList.toggle('is-active', isActive);
            if (isActive) {
                panel.removeAttribute('hidden');
            } else {
                panel.setAttribute('hidden', 'hidden');
            }
        });
    }

    function request(method, path, body) {
        var options = {
            method: method,
            headers: {
                'Content-Type': 'application/json',
                'X-WP-Nonce': WPCGPT_SETTINGS_CONFIG.nonce,
            },
        };

        if (body) {
            options.body = JSON.stringify(body);
        }

        return fetch(WPCGPT_SETTINGS_CONFIG.restBase + path, options).then(function (response) {
            return response.json().then(function (payload) {
                if (!response.ok) {
                    throw new Error((payload && payload.message) || 'Anfrage fehlgeschlagen.');
                }
                return payload;
            });
        });
    }

    function renderConfigurationLogUsers(users) {
        if (!configurationLogUserFilterEl) {
            return;
        }

        var selectedValue = String(configurationLogUserFilterEl.value || '');
        configurationLogUserFilterEl.innerHTML = '';

        var allOption = document.createElement('option');
        allOption.value = '';
        allOption.textContent = 'Alle';
        configurationLogUserFilterEl.appendChild(allOption);

        (users || []).forEach(function (user) {
            var userId = parseInt((user && user.user_id) || 0, 10);
            if (isNaN(userId) || userId <= 0) {
                return;
            }

            var option = document.createElement('option');
            option.value = String(userId);
            var userName = String((user && user.user_name) || '').trim();
            option.textContent = userName ? userName + ' (#' + userId + ')' : 'User #' + userId;
            configurationLogUserFilterEl.appendChild(option);
        });

        if (selectedValue && configurationLogUserFilterEl.querySelector('option[value="' + selectedValue + '"]')) {
            configurationLogUserFilterEl.value = selectedValue;
        } else {
            configurationLogUserFilterEl.value = '';
        }
    }

    function renderConfigurationLogEntries(entries) {
        if (!configurationLogRowsEl) {
            return;
        }

        configurationLogRowsEl.innerHTML = '';
        if (!entries || !entries.length) {
            var emptyRow = document.createElement('tr');
            var emptyCell = document.createElement('td');
            emptyCell.colSpan = 5;
            emptyCell.textContent = 'Keine Eintraege gefunden.';
            emptyRow.appendChild(emptyCell);
            configurationLogRowsEl.appendChild(emptyRow);
            return;
        }

        entries.forEach(function (entry) {
            var row = document.createElement('tr');

            var changedAtCell = document.createElement('td');
            changedAtCell.textContent = String((entry && entry.changed_at) || '');
            row.appendChild(changedAtCell);

            var userCell = document.createElement('td');
            var userId = parseInt((entry && entry.user_id) || 0, 10);
            var userName = String((entry && entry.user_name) || '').trim();
            userCell.textContent = userId > 0 ? (userName ? userName + ' (#' + userId + ')' : '#' + userId) : '-';
            row.appendChild(userCell);

            var configIdCell = document.createElement('td');
            configIdCell.textContent = String((entry && entry.config_entry_id) || '');
            row.appendChild(configIdCell);

            var fieldCell = document.createElement('td');
            fieldCell.textContent = String((entry && entry.field_name) || '');
            row.appendChild(fieldCell);

            var oldValueCell = document.createElement('td');
            oldValueCell.style.whiteSpace = 'pre-wrap';
            oldValueCell.style.wordBreak = 'break-word';
            oldValueCell.textContent = String((entry && entry.old_value) || '');
            row.appendChild(oldValueCell);

            configurationLogRowsEl.appendChild(row);
        });
    }

    function loadConfigurationLog(showStatus) {
        if (!configurationLogRowsEl) {
            return Promise.resolve();
        }

        var params = [];
        var userFilter = configurationLogUserFilterEl ? String(configurationLogUserFilterEl.value || '').trim() : '';
        var fieldFilter = configurationLogFieldFilterEl ? String(configurationLogFieldFilterEl.value || '').trim() : '';
        var dateFrom = configurationLogDateFromFilterEl ? String(configurationLogDateFromFilterEl.value || '').trim() : '';
        var dateTo = configurationLogDateToFilterEl ? String(configurationLogDateToFilterEl.value || '').trim() : '';

        if (userFilter) {
            params.push('user_id=' + encodeURIComponent(userFilter));
        }
        if (fieldFilter) {
            params.push('field_name=' + encodeURIComponent(fieldFilter));
        }
        if (dateFrom) {
            params.push('date_from=' + encodeURIComponent(dateFrom));
        }
        if (dateTo) {
            params.push('date_to=' + encodeURIComponent(dateTo));
        }
        params.push('limit=200');

        if (showStatus) {
            setStatus('Konfigurationsprotokoll wird geladen...', false);
        }

        return request('GET', '/settings/configuration-log?' + params.join('&'))
            .then(function (payload) {
                renderConfigurationLogUsers(payload && payload.users ? payload.users : []);
                renderConfigurationLogEntries(payload && payload.entries ? payload.entries : []);
                if (showStatus) {
                    setStatus('Konfigurationsprotokoll geladen.', false);
                }
            })
            .catch(function (error) {
                if (showStatus) {
                    setStatus(error.message, true);
                }
            });
    }

    function fillForm(data) {
        renderConfigurationRows(data.configuration_entries || []);
        renderRoomAttributeRows(data.room_attributes || []);

        if (transientModeEnabledInput) {
            transientModeEnabledInput.checked = !!(data && data.transient_mode_enabled);
        }

        if (storeRequestEnabledInput) {
            storeRequestEnabledInput.checked = !!(data && data.store_request);
        }

        if (assistantIconIdInput) {
            assistantIconIdInput.value = String(parseInt((data && data.assistant_icon_id) || 0, 10) || 0);
        }
        renderIconPreview(assistantIconPreview, (data && data.assistant_icon_url) || '');

        var theme = (data && data.ui_theme && typeof data.ui_theme === 'object') ? data.ui_theme : {};
        THEME_FIELDS.forEach(function (key) {
            var input = document.getElementById(toThemeInputId(key));
            if (!input) {
                return;
            }

            input.value = String(theme[key] || '');
        });

        if (data.has_api_key) {
            apiKeyCurrentEl.textContent = 'Aktueller API-Key: ' + (data.api_key_masked || '(versteckt)');
        } else {
            apiKeyCurrentEl.textContent = 'Es ist noch kein API-Key gespeichert.';
        }
    }

    function loadSettings() {
        setStatus('Einstellungen werden geladen...', false);
        request('GET', '/settings')
            .then(function (data) {
                fillForm(data);
                loadConfigurationLog(false);
                setStatus('Einstellungen geladen.', false);
            })
            .catch(function (error) {
                setStatus(error.message, true);
            });
    }

    form.addEventListener('submit', function (event) {
        event.preventDefault();

        var payload = {
            configuration_entries: collectConfigurationEntries(),
            room_attributes: collectRoomAttributes(),
            assistant_icon_id: assistantIconIdInput ? parseInt(assistantIconIdInput.value || '0', 10) || 0 : 0,
            transient_mode_enabled: transientModeEnabledInput ? !!transientModeEnabledInput.checked : false,
            store_request: storeRequestEnabledInput ? !!storeRequestEnabledInput.checked : false,
            ui_theme: {},
        };

        THEME_FIELDS.forEach(function (key) {
            var input = document.getElementById(toThemeInputId(key));
            payload.ui_theme[key] = input ? input.value.trim() : '';
        });

        var apiKeyValue = apiKeyInput.value.trim();
        if (apiKeyValue) {
            payload.api_key = apiKeyValue;
        }

        setStatus('Einstellungen werden gespeichert...', false);

        request('POST', '/settings', payload)
            .then(function (data) {
                apiKeyInput.value = '';
                fillForm(data);
                loadConfigurationLog(false);
                setStatus('Einstellungen gespeichert.', false);
            })
            .catch(function (error) {
                setStatus(error.message, true);
            });
    });

    if (configurationAddBtn) {
        configurationAddBtn.addEventListener('click', function () {
            if (configurationRowsEl) {
                configurationRowsEl.appendChild(createConfigurationRow(null));
            }
        });
    }

    if (roomAttributeAddBtn && roomAttributeRowsEl) {
        roomAttributeAddBtn.addEventListener('click', function () {
            roomAttributeRowsEl.appendChild(createRoomAttributeRow(''));
        });
    }

    if (assistantIconUploadBtn && assistantIconIdInput) {
        assistantIconUploadBtn.addEventListener('click', function () {
            openImagePicker(function (selected) {
                assistantIconIdInput.value = String(selected.id || 0);
                renderIconPreview(assistantIconPreview, selected.url || '');
            });
        });
    }

    if (assistantIconRemoveBtn && assistantIconIdInput) {
        assistantIconRemoveBtn.addEventListener('click', function () {
            assistantIconIdInput.value = '0';
            renderIconPreview(assistantIconPreview, '');
        });
    }

    if (configurationLogLoadBtn) {
        configurationLogLoadBtn.addEventListener('click', function () {
            loadConfigurationLog(true);
        });
    }

    Array.prototype.forEach.call(tabButtons, function (button) {
        button.addEventListener('click', function () {
            var tabId = button.getAttribute('data-tab');
            if (!tabId) {
                return;
            }

            setActiveTab(tabId);
        });
    });

    setActiveTab('general');

    loadSettings();
})();
