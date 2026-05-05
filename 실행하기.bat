@echo off
chcp 65001 > nul
echo ==========================================
echo CRM 자동발송 대시보드를 시작합니다...
echo 이 검은 창을 닫으면 시스템이 종료됩니다.
echo ==========================================
cd backend
start http://localhost:3000
node server.js
pause
