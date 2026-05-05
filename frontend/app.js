let excelData = [];
let filteredData = [];
let currentFilter = 'all';
const apiUrl = 'http://localhost:3000/api';

// DOM Elements
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const step1 = document.getElementById('step-1');
const step2 = document.getElementById('step-2');
const step3 = document.getElementById('step-3');
const dataTableBody = document.querySelector('#data-table tbody');
const targetCount = document.getElementById('target-count');
const messageText = document.getElementById('message-text');
const sendBtn = document.getElementById('send-btn');
const filterBtns = document.querySelectorAll('.filter-btn');
const customSearchBtn = document.getElementById('custom-search-btn');
const customSearchInput = document.getElementById('custom-search-input');

// Drag and Drop Events
dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
});

dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('dragover');
});

dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files.length) {
        handleFileUpload(e.dataTransfer.files[0]);
    }
});

fileInput.addEventListener('change', (e) => {
    if (e.target.files.length) {
        handleFileUpload(e.target.files[0]);
    }
});

// File Upload Handler
async function handleFileUpload(file) {
    if (!file.name.match(/\.(xlsx|xls|csv)$/)) {
        alert('엑셀 파일(.xlsx, .xls) 또는 CSV 파일만 업로드 가능합니다.');
        return;
    }

    const formData = new FormData();
    formData.append('file', file);

    try {
        dropZone.innerHTML = '<i data-lucide="loader" class="upload-icon lucide-loader"></i><h3>데이터를 분석하는 중...</h3>';
        lucide.createIcons();

        const response = await fetch(`${apiUrl}/parse-excel`, {
            method: 'POST',
            body: formData
        });

        const result = await response.json();
        
        if (result.success) {
            excelData = result.data;
            if (!excelData || excelData.length === 0) {
                alert('서버에서 데이터를 성공적으로 읽었지만, 전화번호를 하나도 찾지 못했습니다.\n서버 터미널의 로그를 확인해주세요.');
                resetApp();
                return;
            }
            applyFilter('all'); // 초기에는 전체 데이터 보여줌
            goToStep(2);
        } else {
            alert(result.message);
            resetApp();
        }
    } catch (error) {
        console.error(error);
        alert('서버 연결에 실패했습니다. 서버가 실행 중인지 확인해주세요.');
        resetApp();
    }
}

// 필터링 이벤트
filterBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
        // 활성화 스타일 변경
        filterBtns.forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        customSearchInput.value = ''; // 커스텀 검색창 초기화
        
        // 데이터 필터링 적용
        applyFilter(e.target.dataset.filter);
    });
});

// 자유 검색 이벤트
customSearchBtn.addEventListener('click', () => {
    filterBtns.forEach(b => b.classList.remove('active'));
    applyFilter('custom');
});

customSearchInput.addEventListener('keyup', (e) => {
    if (e.key === 'Enter') {
        filterBtns.forEach(b => b.classList.remove('active'));
        applyFilter('custom');
    }
});

// 데이터 필터링 (시나리오) 로직
function applyFilter(filterType) {
    currentFilter = filterType;
    const today = new Date();
    const currentMonth = (today.getMonth() + 1).toString().padStart(2, '0');
    const currentDay = today.getDate().toString().padStart(2, '0');

    // 다음달 계산 (만기 1달 전용)
    const nextMonthDate = new Date(today.getFullYear(), today.getMonth() + 1, today.getDate());
    const nextMonthStr = nextMonthDate.getFullYear() + "-" + (nextMonthDate.getMonth() + 1).toString().padStart(2, '0');

    filteredData = excelData.filter(row => {
        const raw = row.raw || [];
        
        // 1. 생일자 (주민번호로 판단)
        if (filterType === 'birthday') {
            let birthMonth = null;
            for(let cell of raw) {
                let s = String(cell || '').replace(/[^0-9]/g, '');
                // 주민번호 앞자리(6자리) 혹은 뒷자리포함(13자리) 형태를 찾음
                if (s.length >= 6 && s.length <= 13) {
                    // 첫 두자리가 년도, 다음 두자리가 월
                    let month = s.substring(2, 4);
                    let monthInt = parseInt(month);
                    if (monthInt >= 1 && monthInt <= 12) {
                        birthMonth = month;
                        break;
                    }
                }
            }
            return birthMonth === currentMonth;
        }

        // 2. 계약일(가입일) 감사 (계약일의 월, 일이 오늘과 같은지)
        if (filterType === 'contract_anniversary') {
            let match = false;
            for(let cell of raw) {
                let s = String(cell || '').replace(/[^0-9]/g, '');
                if (s.length >= 6 && s.length <= 8) {
                    let monthDay = s.slice(-4); // MMDD
                    if (monthDay === (currentMonth + currentDay)) {
                        match = true;
                        break;
                    }
                }
            }
            return match;
        }

        // 3. 만기 1달 전 (만기일의 YYYY-MM이 다음달과 같은지)
        if (filterType === 'expire_1month') {
            let match = false;
            for(let cell of raw) {
                let s = String(cell || '').replace(/[^0-9]/g, '');
                if (s.length === 8) { // YYYYMMDD
                    let yyyyMm = s.substring(0, 4) + "-" + s.substring(4, 6);
                    if (yyyyMm === nextMonthStr) {
                        match = true;
                        break;
                    }
                }
            }
            return match;
        }

        // 4. 상령일 1달 전 (생일로부터 +5개월인 달이 이번달인지)
        if (filterType === 'ins_age_1month') {
            let match = false;
            for(let cell of raw) {
                let s = String(cell || '').replace(/[^0-9]/g, '');
                if (s.length >= 6 && s.length <= 13) {
                    let monthInt = parseInt(s.substring(2, 4));
                    if (monthInt >= 1 && monthInt <= 12) {
                        // 상령일은 생일 + 6개월. 그 1달 전은 생일 + 5개월.
                        let targetMonth = (monthInt + 5) % 12;
                        if (targetMonth === 0) targetMonth = 12;
                        if (targetMonth === parseInt(currentMonth)) {
                            match = true;
                            break;
                        }
                    }
                }
            }
            return match;
        }

        // 5. 자유 검색 (키워드 및 나이)
        if (filterType === 'custom') {
            const query = customSearchInput.value.trim().toLowerCase();
            if (!query) return true;

            // '40세' 같이 나이를 검색하는지 확인 (주민번호로 계산)
            const ageMatch = query.match(/(\d+)(세|살)/);
            if (ageMatch) {
                let searchAge = parseInt(ageMatch[1]);
                let match = false;
                for(let cell of raw) {
                    let s = String(cell || '').replace(/[^0-9]/g, '');
                    if (s.length >= 6 && s.length <= 13) {
                        let year = parseInt(s.substring(0, 2));
                        let month = parseInt(s.substring(2, 4));
                        if (month >= 1 && month <= 12) {
                            // 단순 나이 계산 (오차 범위 +- 1살 허용)
                            let birthYear = year > 30 ? 1900 + year : 2000 + year; 
                            let currentYear = today.getFullYear();
                            let age = currentYear - birthYear;
                            if (age === searchAge || age === searchAge - 1 || age === searchAge + 1) {
                                match = true;
                                break;
                            }
                        }
                    }
                }
                if (match) return true;
            }

            // 일반 키워드 검색 (모든 셀 스캔)
            let match = false;
            for(let cell of raw) {
                if (String(cell || '').toLowerCase().includes(query)) {
                    match = true;
                    break;
                }
            }
            return match;
        }

        return true; // 'all'
    });

    renderTable();
}

// Render Table
function renderTable() {
    targetCount.textContent = filteredData.length;
    dataTableBody.innerHTML = '';
    
    // 최대 50개만 화면에 표시 (성능을 위해)
    const displayData = filteredData.slice(0, 50);
    
    displayData.forEach(row => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${row.name}</td>
            <td>${formatPhone(row.phone)}</td>
            <td><span class="step-badge" style="background: rgba(255,255,255,0.1); color: #fff;">${row.group || '-'}</span></td>
            <td class="preview-cell" id="preview-${row.phone}">${generateMessage(row)}</td>
        `;
        dataTableBody.appendChild(tr);
    });

    if (filteredData.length > 50) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td colspan="4" style="text-align: center; color: var(--text-secondary)">외 ${filteredData.length - 50}명의 데이터가 더 있습니다.</td>`;
        dataTableBody.appendChild(tr);
    }
}

// 실시간 메시지 미리보기 업데이트
messageText.addEventListener('input', () => {
    const displayData = filteredData.slice(0, 50);
    displayData.forEach(row => {
        const previewCell = document.getElementById(`preview-${row.phone}`);
        if (previewCell) {
            previewCell.textContent = generateMessage(row);
        }
    });
});

// 템플릿 변수 치환
function generateMessage(row) {
    let msg = messageText.value || '메시지 내용을 입력하세요.';
    msg = msg.replace(/{이름}/g, row.name);
    return msg;
}

// 태그 삽입
window.insertTag = function(tag) {
    const cursorPosition = messageText.selectionStart;
    const textBefore = messageText.value.substring(0, cursorPosition);
    const textAfter = messageText.value.substring(cursorPosition);
    
    messageText.value = textBefore + tag + textAfter;
    messageText.focus();
    
    // 이벤트를 강제로 발생시켜 미리보기를 업데이트
    messageText.dispatchEvent(new Event('input'));
}

// 발송 처리
sendBtn.addEventListener('click', async () => {
    if (filteredData.length === 0) {
        alert('발송할 대상자가 없습니다. 조건을 다시 확인해주세요.');
        return;
    }

    const senderPhone = document.getElementById('sender-phone').value.replace(/[^0-9]/g, '');
    const apiKey = document.getElementById('api-key').value;
    const apiSecret = document.getElementById('api-secret').value;
    const templateText = messageText.value;

    if (!senderPhone || !apiKey || !apiSecret || !templateText) {
        alert('발신번호, API 정보, 메시지 내용을 모두 입력해주세요.');
        return;
    }

    // 발송 데이터 준비
    const messages = filteredData.map(row => ({
        to: row.phone,
        from: senderPhone,
        text: generateMessage(row)
    }));

    if (!confirm(`총 ${messages.length}건의 메시지를 발송하시겠습니까?\n과금이 발생할 수 있습니다.`)) {
        return;
    }

    sendBtn.innerHTML = '<i data-lucide="loader" class="lucide-loader"></i> 발송 중...';
    sendBtn.disabled = true;
    lucide.createIcons();

    try {
        const response = await fetch(`${apiUrl}/send-messages`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                apiKey,
                apiSecret,
                messages
            })
        });

        const result = await response.json();
        
        if (result.success) {
            showResult(true, `총 ${messages.length}건 발송 요청 완료`, JSON.stringify(result.result, null, 2));
        } else {
            showResult(false, '발송 실패', result.message + '\n\n' + JSON.stringify(result.error, null, 2));
        }
    } catch (error) {
        showResult(false, '서버 오류', error.message);
    } finally {
        sendBtn.innerHTML = '<i data-lucide="zap"></i> 발송 시작';
        sendBtn.disabled = false;
        lucide.createIcons();
    }
});

// 유틸리티
function formatPhone(phone) {
    if (phone.length === 11) {
        return phone.replace(/(\d{3})(\d{4})(\d{4})/, '$1-$2-$3');
    }
    return phone;
}

function goToStep(step) {
    document.querySelectorAll('.step-card').forEach(card => {
        card.style.display = 'none';
        card.classList.remove('active');
    });
    
    const target = document.getElementById(`step-${step}`);
    target.style.display = 'block';
    // 약간의 딜레이를 주어 애니메이션이 작동하도록 함
    setTimeout(() => {
        target.classList.add('active');
    }, 10);
}

function showResult(success, title, log) {
    const iconContainer = document.getElementById('result-icon-container');
    const icon = document.getElementById('result-icon');
    const msg = document.getElementById('result-message');
    const logEl = document.getElementById('result-log');

    if (success) {
        iconContainer.className = 'result-icon success';
        iconContainer.innerHTML = '<i data-lucide="check-circle"></i>';
    } else {
        iconContainer.className = 'result-icon error';
        iconContainer.innerHTML = '<i data-lucide="x-circle"></i>';
    }
    
    msg.textContent = title;
    logEl.textContent = log;
    
    goToStep(3);
    lucide.createIcons();
}

window.resetApp = function() {
    excelData = [];
    filteredData = [];
    dropZone.innerHTML = `
        <i data-lucide="file-spreadsheet" class="upload-icon"></i>
        <h3>고객 명부 엑셀 파일을 드래그하거나 클릭하여 업로드하세요.</h3>
        <p>(.xlsx, .xls, .csv 지원)</p>
        <button class="btn primary" onclick="document.getElementById('file-input').click()">파일 선택</button>
    `;
    fileInput.value = '';
    
    // 필터 초기화
    filterBtns.forEach(b => b.classList.remove('active'));
    document.querySelector('.filter-btn[data-filter="all"]').classList.add('active');
    currentFilter = 'all';

    goToStep(1);
    lucide.createIcons();
}
