(function () {
    var root = document.getElementById('wpcgpt-app');
    if (!root || typeof WPCGPT_CONFIG === 'undefined') {
        return;
    }

    var roomList = document.getElementById('wpcgpt-room-list');
    var chatList = document.getElementById('wpcgpt-chat-list');
    var messageList = document.getElementById('wpcgpt-message-list');
    var statusEl = document.getElementById('wpcgpt-status');
    var createBtn = document.getElementById('wpcgpt-create-room');
    var createChatBtn = document.getElementById('wpcgpt-create-chat');
    var sendMessageBtn = document.getElementById('wpcgpt-send-message');
    var nameInput = document.getElementById('wpcgpt-room-name');
    var chatTitleInput = document.getElementById('wpcgpt-chat-title');
    var messageInput = document.getElementById('wpcgpt-message-input');

    if (createBtn && nameInput) {
        nameInput.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                createBtn.click();
            }
        });
    }

    if (createChatBtn && chatTitleInput) {
        chatTitleInput.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                createChatBtn.click();
            }
        });
    }

    var selectedRoomId = null;
    var selectedChatId = null;
    var selectedChatInputLocked = false;

    function setStatus(message, isError) {
        statusEl.textContent = message;
        statusEl.style.color = isError ? '#b00020' : '#2d6a4f';
    }

    function setChatInputLocked(locked) {
        selectedChatInputLocked = locked;
        if (messageInput) {
            messageInput.disabled = locked;
        }
        if (sendMessageBtn) {
            sendMessageBtn.disabled = locked;
        }
    }

    function request(path, options) {
        var requestOptions = Object.assign(
            {
                headers: {
                    'Content-Type': 'application/json',
                    'X-WP-Nonce': WPCGPT_CONFIG.nonce,
                },
            },
            options || {}
        );

        return fetch(WPCGPT_CONFIG.restBase + path, requestOptions).then(function (response) {
            return response.json().then(function (body) {
                if (!response.ok) {
                    var message = (body && body.message) || 'Anfrage fehlgeschlagen.';
                    var error = new Error(message);
                    error.code = body && body.code ? String(body.code) : '';
                    throw error;
                }
                return body;
            });
        });
    }

    function renderRooms(rooms) {
        roomList.innerHTML = '';

        if (!rooms.length) {
            var empty = document.createElement('li');
            empty.textContent = 'Noch keine Raeume.';
            roomList.appendChild(empty);
            return;
        }

        rooms.forEach(function (room) {
            var li = document.createElement('li');
            li.textContent = room.name + ' (ID: ' + room.id + ')';

            var deleteBtn = document.createElement('button');
            deleteBtn.type = 'button';
            deleteBtn.textContent = 'Löschen';
            deleteBtn.style.marginLeft = '8px';
            deleteBtn.addEventListener('click', function () {
                request('/rooms/' + room.id, { method: 'DELETE' })
                    .then(function () {
                        setStatus('Raum gelöscht.', false);
                        loadRooms();
                    })
                    .catch(function (error) {
                        setStatus(error.message, true);
                    });
            });

            li.appendChild(deleteBtn);

            var openBtn = document.createElement('button');
            openBtn.type = 'button';
            openBtn.textContent = 'Öffnen';
            openBtn.style.marginLeft = '8px';
            openBtn.addEventListener('click', function () {
                selectedRoomId = room.id;
                setStatus('Ausgewaehlter Raum: ' + room.name, false);
                loadChats(room.id);
            });

            li.appendChild(openBtn);
            roomList.appendChild(li);
        });
    }

    function renderChats(chats) {
        chatList.innerHTML = '';

        if (!chats.length) {
            var empty = document.createElement('li');
            empty.textContent = 'Keine Chats im ausgewaehlten Raum.';
            chatList.appendChild(empty);
            selectedChatId = null;
            messageList.innerHTML = '';
            return;
        }

        chats.forEach(function (chat) {
            var li = document.createElement('li');
            li.textContent = chat.title + ' (ID: ' + chat.id + ')';

            var openBtn = document.createElement('button');
            openBtn.type = 'button';
            openBtn.textContent = 'Chat öffnen';
            openBtn.style.marginLeft = '8px';
            openBtn.addEventListener('click', function () {
                selectedChatId = chat.id;
                setChatInputLocked(false);
                setStatus('Ausgewaehlter Chat: ' + chat.title, false);
                loadChatFlowState(chat.id);
                loadMessages(chat.id);
            });

            li.appendChild(openBtn);
            chatList.appendChild(li);
        });
    }

    function renderMessages(messages) {
        messageList.innerHTML = '';

        if (!messages.length) {
            var empty = document.createElement('li');
            empty.textContent = 'Noch keine Nachrichten.';
            messageList.appendChild(empty);
            return;
        }

        messages.forEach(function (message) {
            var li = document.createElement('li');
            li.textContent = message.role + ': ' + message.content;
            messageList.appendChild(li);
        });
    }

    function loadMessages(chatId) {
        request('/chats/' + chatId + '/messages', { method: 'GET' })
            .then(function (messages) {
                renderMessages(messages);
            })
            .catch(function (error) {
                setStatus(error.message, true);
            });
    }

    function loadChatFlowState(chatId) {
        request('/chats/' + chatId, { method: 'GET' })
            .then(function (chat) {
                if (selectedChatId !== chatId) {
                    return;
                }

                if (chat && chat.flow_ai_fallback_blocked) {
                    setChatInputLocked(true);
                    setStatus('Der Flow ist beendet oder abgebrochen. Der AI-Fallback ist deaktiviert; in diesem Chat sind keine weiteren Nachrichten möglich.', true);
                }
            })
            .catch(function (error) {
                if (selectedChatId === chatId) {
                    setStatus(error.message, true);
                }
            });
    }

    function loadChats(roomId) {
        request('/rooms/' + roomId + '/chats', { method: 'GET' })
            .then(function (chats) {
                renderChats(chats);
            })
            .catch(function (error) {
                setStatus(error.message, true);
            });
    }

    function loadRooms() {
        setStatus('Raeume werden geladen...', false);
        request('/rooms', { method: 'GET' })
            .then(function (rooms) {
                renderRooms(rooms);
                setStatus('Raeume geladen.', false);
            })
            .catch(function (error) {
                setStatus(error.message, true);
            });
    }

    createBtn.addEventListener('click', function () {
        var name = (nameInput.value || '').trim();
        if (!name) {
            setStatus('Bitte einen Raumnamen eingeben.', true);
            return;
        }

        request('/rooms', {
            method: 'POST',
            body: JSON.stringify({ name: name }),
        })
            .then(function () {
                nameInput.value = '';
                setStatus('Raum erstellt.', false);
                loadRooms();
            })
            .catch(function (error) {
                setStatus(error.message, true);
            });
    });

    refreshBtn.addEventListener('click', loadRooms);

    createChatBtn.addEventListener('click', function () {
        if (!selectedRoomId) {
            setStatus('Bitte zuerst einen Raum wählen.', true);
            return;
        }

        var title = (chatTitleInput.value || '').trim() || 'Neuer Chat';

        request('/rooms/' + selectedRoomId + '/chats', {
            method: 'POST',
            body: JSON.stringify({ title: title }),
        })
            .then(function () {
                chatTitleInput.value = '';
                setStatus('Chat erstellt.', false);
                loadChats(selectedRoomId);
            })
            .catch(function (error) {
                setStatus(error.message, true);
            });
    });

    sendMessageBtn.addEventListener('click', function () {
        if (!selectedChatId) {
            setStatus('Bitte zuerst einen Chat wählen.', true);
            return;
        }

        if (selectedChatInputLocked) {
            return;
        }

        var message = (messageInput.value || '').trim();
        if (!message) {
            setStatus('Bitte eine Nachricht eingeben.', true);
            return;
        }

        setStatus('Nachricht wird gesendet...', false);

        request('/chats/' + selectedChatId + '/send', {
            method: 'POST',
            body: JSON.stringify({ message: message }),
        })
            .then(function () {
                messageInput.value = '';
                setStatus('Antwort wurde gespeichert.', false);
                loadMessages(selectedChatId);
            })
            .catch(function (error) {
                if (error.code === 'flow_ai_fallback_disabled') {
                    setChatInputLocked(true);
                }
                setStatus(error.message, true);
            });
    });

    loadRooms();
})();
