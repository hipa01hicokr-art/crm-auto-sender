const express = require('express');
const multer = require('multer');
const xlsx = require('xlsx');
const cors = require('cors');
const path = require('path');
const { SolapiMessageService } = require('solapi');
require('dotenv').config();

const app = express();
const port = 3000;

// 미들웨어
app.use(cors());
app.use(express.json());
// 프론트엔드 폴더를 정적 파일로 서빙
app.use(express.static(path.join(__dirname, '../frontend')));

// 파일 업로드를 위한 multer 설정 (메모리에 저장)
const upload = multer({ storage: multer.memoryStorage() });

// 솔라피 서비스 인스턴스 (API 키는 프론트에서 받거나 env에서 받음)
// 초기화는 요청 시 동적으로 진행합니다.

// 엑셀 파싱 API
app.post('/api/parse-excel', upload.single('file'), (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: '파일이 없습니다.' });
        }

        // 엑셀 또는 CSV 읽기
        let workbook;
        const fileName = req.file.originalname.toLowerCase();
        
        if (fileName.endsWith('.csv')) {
            // CSV는 한글(UTF-8) 깨짐 방지를 위해 문자열로 먼저 변환 후 파싱
            const csvString = req.file.buffer.toString('utf8');
            workbook = xlsx.read(csvString, { type: 'string' });
        } else {
            workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
        }
        
        // 모든 시트를 순회하며 전화번호 데이터가 있는 시트를 찾습니다.
        let parsedData = [];
        
        for (const sheetName of workbook.SheetNames) {
            const sheet = workbook.Sheets[sheetName];
            let rawData = xlsx.utils.sheet_to_json(sheet, { header: 1 });
            
            let headerRowIndex = -1;
            let nameColIdx = -1;
            let groupColIdx = -1;
            let noteColIdx = -1;

            // 먼저 제목(헤더) 줄이 어딘지 대략 찾는다 (최대 20번째 줄까지)
            for (let i = 0; i < Math.min(rawData.length, 20); i++) {
                const row = rawData[i];
                if (!row || !Array.isArray(row)) continue;
                for (let j = 0; j < row.length; j++) {
                    let cell = String(row[j] || '').toLowerCase();
                    if (cell.includes('이름') || cell.includes('성명') || cell.includes('고객')) nameColIdx = j;
                    if (cell.includes('그룹') || cell.includes('분류')) groupColIdx = j;
                    if (cell.includes('비고') || cell.includes('note') || cell.includes('특이사항')) noteColIdx = j;
                }
                if (nameColIdx !== -1 || groupColIdx !== -1 || noteColIdx !== -1) {
                    headerRowIndex = i;
                    break;
                }
            }

            // 모든 행 데이터를 분석
            rawData.forEach((row, rowIndex) => {
                if (rowIndex === headerRowIndex) return; // 헤더 줄 건너뛰기
                if (!row || !Array.isArray(row)) return;

                let phone = null;
                let name = '고객';
                let group = '';
                let note = '';

                // 1. 해당 줄의 모든 칸(셀)을 뒤져서 '010' 번호 형태 찾기
                for (let j = 0; j < row.length; j++) {
                    let val = row[j];
                    if (val === null || val === undefined) continue;
                    let strVal = val.toString().replace(/[^0-9]/g, '');
                    if (strVal.length === 10 && strVal.startsWith('1')) strVal = '0' + strVal; // 앞의 0이 잘린 경우 복구
                    if (strVal.length >= 10 && strVal.length <= 11 && strVal.startsWith('01')) {
                        phone = strVal; // 전화번호 발견
                        break; // 찾았으면 반복 중지
                    }
                }

                if (!phone) return; // 이 줄에 전화번호가 없으면 고객 데이터가 아니므로 스킵

                // 2. 다른 정보 매칭 (이름, 그룹 등)
                if (nameColIdx !== -1 && row[nameColIdx]) name = String(row[nameColIdx]);
                if (groupColIdx !== -1 && row[groupColIdx]) group = String(row[groupColIdx]);
                if (noteColIdx !== -1 && row[noteColIdx]) note = String(row[noteColIdx]);

                parsedData.push({
                    name,
                    phone,
                    group,
                    note,
                    raw: row
                });
            });

            // 만약 이 시트에서 전화번호를 하나라도 찾았다면, 데이터가 있는 시트이므로 검색 종료!
            if (parsedData.length > 0) {
                break;
            }
        }

        if (parsedData.length === 0) {
            return res.status(400).json({ 
                success: false, 
                message: `[오류] 엑셀의 모든 탭(시트)을 검사했지만 전화번호를 찾지 못했습니다.` 
            });
        }

        res.json({ success: true, data: parsedData });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: '엑셀 파싱 중 오류가 발생했습니다.' });
    }
});

// 솔라피 발송 API
app.post('/api/send-messages', async (req, res) => {
    try {
        const { apiKey, apiSecret, messages } = req.body;
        
        if (!apiKey || !apiSecret) {
            return res.status(400).json({ success: false, message: 'API 키 정보가 부족합니다.' });
        }

        const messageService = new SolapiMessageService(apiKey, apiSecret);
        
        // 솔라피 메시지 포맷으로 변환
        const messagePayloads = messages.map(msg => ({
            to: msg.to,
            from: msg.from, // 보내는 사람 번호 (솔라피에 등록된 발신번호여야 함)
            text: msg.text,
            // 만약 MMS/카카오톡을 위한 부가 정보가 필요하다면 여기에 추가 (예: imageId)
        }));

        // 다량 발송
        const result = await messageService.send(messagePayloads);
        
        res.json({ success: true, result });
    } catch (error) {
        console.error('발송 에러:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message || '메시지 발송 중 오류가 발생했습니다.',
            error: error 
        });
    }
});

app.listen(port, () => {
    console.log(`서버가 시작되었습니다: http://localhost:${port}`);
});
