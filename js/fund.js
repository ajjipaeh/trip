// =========================================================
// 💼 ข้อมูลพื้นฐานและการตั้งค่า (Configuration)
// =========================================================
let fundMetaData = {
    lastUpdated: "กำลังดึงข้อมูล...",
    nextDueDate: "15 พ.ย. 2569"
};

// ใช้โครงสร้าง Expenses แบบเดิม ผสม Transactions
let membersData = [];
let expensesData = [];
let transactionsData = [];
let subGroupPaymentsData = [];
const __subPayInFlight = new Set();
let mainBillMetaData = [];
const __mainReimbInFlight = new Set();
const __mainPayTickInFlight = new Set();
const __openMainChecklists = new Set();
let tripFinanceSettings = null;
let expenseRequestsData = [];

// 🌐 URL ของ Google Apps Script (ตรวจสอบให้ตรงกับของคุณ)
const API_URL = "https://script.google.com/macros/s/AKfycbw3Ad2IF2oUhRXNA6kQj2iVjnORbslQ3N2PcMWMBH6-GpC4b-ZsAdBSv43pzSd9MIGtow/exec";

// =========================================================
// 🚀 THE SUPER ENGINE: ระบบซิงค์ข้อมูลรอบเดียวใช้ได้ทั้งเว็บ
// =========================================================
window.syncAppData = async function(showLoading = false) {
    // 🌟 1. ดึงรหัสทริปสดๆ จากเครื่องเสมอ (ไม่ใช้ตัวแปรเก่า)
    const tripId = localStorage.getItem('currentTripId'); 
    if (!tripId) return; 

    if (showLoading) {
        Swal.fire({ title: 'กำลังดึงข้อมูลทริปล่าสุด...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    }
    
    try {
        const payload = { action: 'getTripData', tripId: tripId }; // 🌟 ใช้รหัสทริปล่าสุด
        const response = await fetch(API_URL, { 
            method: 'POST', 
            body: JSON.stringify(payload),
            redirect: 'follow' 
        });
        const res = await response.json();
        
        if (res.status === 'success') {
            const data = res.data;
            membersData = data.members || [];
            expensesData = data.expenses || [];
            transactionsData = data.transactions || [];
            subGroupPaymentsData = data.subGroupPayments || [];
            mainBillMetaData = data.mainBillMeta || [];
            tripFinanceSettings = data.tripFinanceSettings || null;
            expenseRequestsData = data.expenseRequests || [];
            
            fundMetaData.lastUpdated = new Date().toLocaleDateString('th-TH', { 
                year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' 
            });
            
            if (typeof renderFundData === 'function') renderFundData(); 

            // อัปเดตข้อมูลมินิเกม
            let settings = data.gameSettings || {};
            const optInput1 = document.getElementById("roulette-opt-1");
            const optInput2 = document.getElementById("roulette-opt-2");
            if (optInput1 && optInput2) {
                optInput1.value = settings.Roulette_Names || membersData.filter(m => m.isActive).map(m => m.name).join('\n');
                optInput2.value = settings.Roulette_Penalties || '';
                if (typeof initDoubleRoulette === 'function') initDoubleRoulette(); 
            }
            for (let i = 1; i <= 6; i++) {
                let diceInput = document.querySelector(`.dice-rule[data-dice="${i}"]`);
                if (diceInput && settings[`Dice_${i}`]) diceInput.value = settings[`Dice_${i}`];
            }
        }
        if (showLoading) Swal.close();  
    } catch (error) {
        console.error(error);
        if(showLoading) Swal.fire('แจ้งเตือน', 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้', 'error');
    }
}

window.openFundPage = function() {
    const pageFund = document.getElementById('page-fund');
    pageFund.classList.remove('d-none');
    
    const overlay = document.getElementById('fund-loading-overlay');
    if (overlay) overlay.classList.remove('d-none');

    // 🌟 2. บังคับโหลดข้อมูลใหม่ "ทุกครั้ง" ที่เปิดหน้ากองกลาง (ลบเงื่อนไขเช็คข้อมูลเก่าทิ้งไปเลย)
    syncAppData(false);
}

window.closeFundPage = function() {
    document.getElementById('page-fund').classList.add('d-none');
}

// =========================================================
// 🧩 Helper จัดการโครงสร้างบิลกลุ่มย่อย (ไม่พึ่ง TRAVEL_ICONS)
// =========================================================
const SUB_GROUP_HEADER_ICON = 'bi-car-front-fill'; // ใช้ค่าเดิมเพื่อรองรับข้อมูลเก่าในชีต
const SUB_BILL_TYPES = [
    { icon: 'bi-ticket-perforated', label: 'ค่าตั๋ว' },
    { icon: 'bi-fuel-pump', label: 'น้ำมัน' },
    { icon: 'bi-signpost-split', label: 'ทางด่วน' },
    { icon: 'bi-car-front', label: 'เช่ารถ/ค่ารถ' },
    { icon: 'bi-cup-hot', label: 'เครื่องดื่ม' },
    { icon: 'bi-shop', label: 'อาหาร/เสบียง' },
    { icon: 'bi-bag-heart', label: 'ซื้อของ' },
    { icon: 'bi-receipt', label: 'อื่นๆ' }
];

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getSubBillTypeLabel(icon) {
    const found = SUB_BILL_TYPES.find(t => t.icon === icon);
    return found ? found.label : 'อื่นๆ';
}

function parseSubGroupHeader(exp) {
    const raw = String(exp.name || '').trim();
    const parts = raw.split(' | สร้างโดย: ');
    return {
        id: Number(exp.id),
        rawName: raw,
        cleanName: parts[0].trim(),
        creator: parts[1] ? parts[1].trim() : '',
        excluded: Array.isArray(exp.excluded) ? exp.excluded.filter(Boolean) : []
    };
}

function getSubGroups() {
    return expensesData
        .filter(e => e.icon === SUB_GROUP_HEADER_ICON)
        .map(parseSubGroupHeader);
}

function findMatchingSubGroup(exp, groups = null) {
    if (exp.icon === SUB_GROUP_HEADER_ICON) return null;
    const list = groups || getSubGroups();
    const nameStr = String(exp.name || '');
    return list.find(g => nameStr.indexOf(`[${g.cleanName}] `) === 0) || null;
}

function parseSubBillItem(exp, groupCleanName) {
    const prefix = `[${groupCleanName}] `;
    const raw = String(exp.name || '');
    const rest = raw.indexOf(prefix) === 0 ? raw.substring(prefix.length) : raw;
    const segments = rest.split(' | ');
    const itemTitle = segments[0].trim();
    let payer = '';
    let creator = '';

    for (let i = 1; i < segments.length; i++) {
        const seg = segments[i].trim();
        if (seg.indexOf('จ่ายโดย: ') === 0) payer = seg.substring('จ่ายโดย: '.length).trim();
        else if (seg.indexOf('สร้างโดย: ') === 0) creator = seg.substring('สร้างโดย: '.length).trim();
    }

    return {
        id: Number(exp.id),
        groupName: groupCleanName,
        itemTitle: itemTitle,
        totalAmount: Number(exp.totalAmount) || 0,
        icon: exp.icon || 'bi-receipt',
        payer: payer,
        creator: creator,
        effectiveCreator: creator || payer
    };
}

function extractSubBillNote(itemTitle, icon) {
    const title = String(itemTitle || '').trim();
    const typeLabel = getSubBillTypeLabel(icon);
    const knownLabels = ['ค่าตั๋ว', 'น้ำมัน', 'ทางด่วน', 'เช่ารถ/ค่ารถ', 'เครื่องดื่ม', 'กาแฟ/เครื่องดื่ม', 'อาหาร/เสบียง', 'เสบียง/มินิมาร์ท', 'ซื้อของ', 'ค่าเดินทาง', 'อื่นๆ'];
    if (title === typeLabel || knownLabels.includes(title)) return '';
    const match = title.match(/^(?:ค่าตั๋ว|น้ำมัน|ทางด่วน|เช่ารถ\/ค่ารถ|เครื่องดื่ม|กาแฟ\/เครื่องดื่ม|อาหาร\/เสบียง|เสบียง\/มินิมาร์ท|ซื้อของ|ค่าเดินทาง|อื่นๆ)\s*\(([\s\S]*)\)$/);
    return match ? match[1].trim() : title;
}

function getCurrentAuthContext() {
    const currentUser = JSON.parse(localStorage.getItem('currentUser')) || {};
    const userName = currentUser.name || 'Guest';
    const myUserObj = membersData.find(m => m.name === userName) || { isActive: true, role: 'Member' };
    const isAdmin = currentUser.role === 'SuperAdmin' || myUserObj.role === 'Admin';
    const treasurerName = String((tripFinanceSettings && tripFinanceSettings.treasurerName) || '').trim();
    const isTreasurer = treasurerName !== '' && treasurerName === userName;
    const isFinanceManager = isAdmin || isTreasurer;
    return { currentUser, userName, myUserObj, isAdmin, isTreasurer, isFinanceManager, treasurerName };
}

// =========================================================
// 💰 Helper Metadata บิลกองกลางหลัก & สถานะสลิป
// =========================================================
function getMainBillMeta(billId) {
    const found = mainBillMetaData.find(m => Number(m.billId) === Number(billId));
    if (!found) {
        return {
            billId: Number(billId),
            payerName: '',
            reimburseMode: 'fund',
            isReimbursed: false,
            receiptUrl: '',
            billStage: 'actual',
            splitMode: 'equal',
            splitDataJson: '',
            depositRefunded: 0,
            depositNote: '',
            updatedBy: ''
        };
    }
    const mode = ['fund', 'offset', 'reimburse'].includes(found.reimburseMode) ? found.reimburseMode : 'fund';
    const stage = found.billStage === 'estimate' ? 'estimate' : 'actual';
    const splitMode = ['equal', 'ratio', 'exact'].includes(found.splitMode) ? found.splitMode : 'equal';
    return {
        billId: Number(billId),
        payerName: mode === 'fund' ? '' : String(found.payerName || '').trim(),
        reimburseMode: mode,
        isReimbursed: mode === 'reimburse' && found.isReimbursed === true,
        receiptUrl: String(found.receiptUrl || '').trim(),
        billStage: stage,
        splitMode: splitMode,
        splitDataJson: String(found.splitDataJson || '').trim(),
        depositRefunded: Math.max(0, Math.round(Number(found.depositRefunded) || 0)),
        depositNote: String(found.depositNote || '').trim(),
        updatedBy: String(found.updatedBy || '').trim()
    };
}

function parseSplitDataJson(raw) {
    if (!raw) return {};
    if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
    try {
        const parsed = JSON.parse(String(raw));
        return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (e) {
        return {};
    }
}

// กระจายยอดเต็มบาทตามน้ำหนัก (Largest Remainder) ให้ผลรวมเท่ากับยอดบิลเป๊ะ
function allocateIntegerByWeights(totalInt, entries) {
    const result = {};
    if (!entries.length || totalInt <= 0) {
        entries.forEach(e => { result[e.name] = 0; });
        return result;
    }

    const valid = entries.filter(e => e.weight > 0);
    entries.forEach(e => { if (!(e.weight > 0)) result[e.name] = 0; });

    const totalWeight = valid.reduce((s, e) => s + e.weight, 0);
    if (totalWeight <= 0) {
        valid.forEach(e => { result[e.name] = 0; });
        return result;
    }

    const parts = valid.map((e, idx) => {
        const exact = (totalInt * e.weight) / totalWeight;
        const base = Math.floor(exact + 1e-9);
        return { name: e.name, idx, base, rem: Math.max(0, exact - base) };
    });

    let remainder = totalInt - parts.reduce((s, p) => s + p.base, 0);
    const sorted = [...parts].sort((a, b) => (b.rem - a.rem) || (a.idx - b.idx));
    for (let i = 0; i < sorted.length && remainder > 0; i++) {
        sorted[i].base += 1;
        remainder -= 1;
    }

    parts.forEach(p => { result[p.name] = p.base; });
    return result;
}

// สูตรกลางคำนวณส่วนแบ่งรายคนของบิลกองกลางหลัก (ปัดเต็มบาทเท่านั้น)
function getMainBillShares(exp, metaOverride = null) {
    const billId = exp.id !== undefined ? exp.id : exp.billId;
    const meta = metaOverride || getMainBillMeta(billId);
    const totalInt = Math.max(0, Math.round(Number(exp.totalAmount) || 0));
    const excluded = Array.isArray(exp.excluded) ? exp.excluded : [];
    const participants = membersData.filter(m => !excluded.includes(m.name)).map(m => m.name);

    const shareMap = {};
    if (participants.length === 0 || totalInt === 0) {
        participants.forEach(name => { shareMap[name] = 0; });
        return shareMap;
    }

    const splitMode = meta.splitMode || 'equal';
    const splitData = parseSplitDataJson(meta.splitDataJson);

    if (splitMode === 'exact') {
        participants.forEach(name => {
            const val = Number(splitData[name]);
            shareMap[name] = (isFinite(val) && val > 0) ? Math.round(val) : 0;
        });
        return shareMap;
    }

    if (splitMode === 'ratio') {
        const entries = participants.map(name => {
            const w = Number(splitData[name]);
            return { name, weight: (isFinite(w) && w > 0) ? w : 0 };
        });
        const totalWeight = entries.reduce((s, e) => s + e.weight, 0);
        if (totalWeight <= 0) {
            return allocateIntegerByWeights(totalInt, participants.map(name => ({ name, weight: 1 })));
        }
        return allocateIntegerByWeights(totalInt, entries);
    }

    return allocateIntegerByWeights(totalInt, participants.map(name => ({ name, weight: 1 })));
}

function getMainBillMemberShare(exp, memberName, metaOverride = null) {
    const shareMap = getMainBillShares(exp, metaOverride);
    return shareMap[memberName] || 0;
}

function getTxStatusKey(tx) {
    const raw = String(tx.status || '').trim();
    if (raw === 'อนุมัติแล้ว') return 'approved';
    if (raw === 'ปฏิเสธ') return 'rejected';
    return 'pending'; // ค่าเริ่มต้นสำหรับ "รอตรวจสอบ"
}

function getSubGroupBillIdsSet() {
    const subGroups = getSubGroups();
    const ids = new Set();
    expensesData.forEach(exp => {
        if (exp.icon === SUB_GROUP_HEADER_ICON || findMatchingSubGroup(exp, subGroups) !== null) {
            ids.add(String(exp.id));
        }
    });
    return ids;
}

function getDrivePreviewUrl(url) {
    if (!url) return '';
    const m = String(url).match(/\/d\/([a-zA-Z0-9_-]+)/) || String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
    return m ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w600` : '';
}

function getSafeHttpUrl(url) {
    const s = String(url || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
}

// =========================================================
// 🖼️ Helper ย่อรูปภาพ, ดูใบเสร็จ และสร้าง QR พร้อมเพย์ (Phase 2A)
// =========================================================
function compressImageFileToBase64(file, maxDim = 1280, quality = 0.78) {
    return new Promise((resolve, reject) => {
        if (!file) return resolve(null);
        const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
        if (!validTypes.includes(file.type)) {
            return reject(new Error('รองรับเฉพาะไฟล์รูป JPG, PNG หรือ WebP เท่านั้น'));
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                let w = img.width;
                let h = img.height;
                if (w > maxDim || h > maxDim) {
                    if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
                    else { w = Math.round((w * maxDim) / h); h = maxDim; }
                }
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);
                const dataUrl = canvas.toDataURL('image/jpeg', quality);
                resolve({
                    base64: dataUrl.split(',')[1],
                    mimeType: 'image/jpeg',
                    fileName: (file.name || 'receipt').replace(/\.[^.]+$/, '') + '.jpg',
                    dataUrl
                });
            };
            img.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
            img.src = e.target.result;
        };
        reader.onerror = () => reject(new Error('เปิดไฟล์ไม่สำเร็จ'));
        reader.readAsDataURL(file);
    });
}

window.openReceiptPreview = function(url, title = 'รูปใบเสร็จ/หลักฐาน') {
    const safeUrl = getSafeHttpUrl(url);
    if (!safeUrl) return Swal.fire('ไม่พบไฟล์', 'ยังไม่มีลิงก์รูปภาพที่ถูกต้อง', 'info');
    const thumbUrl = getDrivePreviewUrl(safeUrl) || safeUrl;
    Swal.fire({
        title: escapeHtml(title),
        html: `
            <img src="${escapeHtml(thumbUrl)}" class="img-fluid rounded-3 border mb-2 w-100" style="max-height:60vh;object-fit:contain;background:#f8f9fa;" onerror="this.classList.add('d-none')">
            <div><a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline-primary rounded-pill px-3"><i class="bi bi-box-arrow-up-right me-1"></i>เปิดรูปขนาดเต็มใน Google Drive</a></div>
        `,
        showConfirmButton: true,
        confirmButtonText: 'ปิด'
    });
};

window.copyTextToClipboard = function(text, label = 'ข้อมูล') {
    const clean = String(text || '').trim();
    if (!clean) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(clean)
            .then(() => Swal.fire({ toast: true, position: 'top', icon: 'success', title: `คัดลอก${label}แล้ว`, showConfirmButton: false, timer: 1400 }))
            .catch(() => Swal.fire(label, clean, 'info'));
    } else {
        Swal.fire(label, clean, 'info');
    }
};

function crc16Ccitt(str) {
    let crc = 0xFFFF;
    for (let i = 0; i < str.length; i++) {
        crc ^= str.charCodeAt(i) << 8;
        for (let j = 0; j < 8; j++) {
            if (crc & 0x8000) crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
            else crc = (crc << 1) & 0xFFFF;
        }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
}

function buildEmvField(tag, value) {
    const s = String(value);
    return `${tag}${String(s.length).padStart(2, '0')}${s}`;
}

function generatePromptPayPayload(promptPayId, amount) {
    let clean = String(promptPayId || '').replace(/\D/g, '');
    if (!clean) return '';
    if (clean.length === 11 && clean.startsWith('66')) clean = '0' + clean.substring(2);

    let targetField = '';
    if (clean.length === 10 && clean.startsWith('0')) {
        targetField = buildEmvField('01', '0066' + clean.substring(1));
    } else if (clean.length === 13) {
        targetField = buildEmvField('02', clean);
    } else if (clean.length === 15) {
        targetField = buildEmvField('03', clean);
    } else {
        return '';
    }

    const merchantInfo = buildEmvField('00', 'A000000677010111') + targetField;
    const numAmt = Number(amount);
    const hasAmt = isFinite(numAmt) && numAmt > 0;

    let payload = buildEmvField('00', '01')
        + buildEmvField('01', hasAmt ? '12' : '11')
        + buildEmvField('29', merchantInfo)
        + buildEmvField('53', '764');
    if (hasAmt) payload += buildEmvField('54', numAmt.toFixed(2));
    payload += buildEmvField('58', 'TH') + '6304';
    return payload + crc16Ccitt(payload);
}

// HTML การ์ดบัญชี/QR ของเหรัญญิก (ใช้ได้ทั้งป๊อปอัปดูบัญชีและใน notifyPayment)
window.buildTreasurerPayCardHTML = function(amount = 0, qrBoxId = 'treasurer-qr-box') {
    const s = tripFinanceSettings || {};
    const safeQr = getSafeHttpUrl(s.qrImageUrl);
    const hasInfo = s.treasurerName || s.bankName || s.accountNo || s.promptPayId || safeQr;
    if (!hasInfo) {
        return `<div class="alert alert-light border small text-muted mb-2 text-center">ยังไม่ได้ตั้งค่าบัญชีเหรัญญิกประจำทริป</div>`;
    }

    const numAmt = Number(amount);
    const amtText = isFinite(numAmt) && numAmt > 0 ? `฿${numAmt.toLocaleString()}` : '';

    let qrAreaHTML = '';
    if (safeQr) {
        const thumbUrl = getDrivePreviewUrl(safeQr) || safeQr;
        qrAreaHTML = `
            <div class="text-center my-2">
                <img src="${escapeHtml(thumbUrl)}" class="img-fluid rounded-3 border bg-white p-1" style="max-height:200px;object-fit:contain;" onerror="this.classList.add('d-none')">
                <div class="mt-1"><a href="${escapeHtml(safeQr)}" target="_blank" rel="noopener" class="small text-decoration-none"><i class="bi bi-box-arrow-up-right me-1"></i>เปิดรูป QR ขนาดเต็ม</a></div>
            </div>
        `;
    } else if (s.promptPayId) {
        qrAreaHTML = `
            <div class="text-center my-2">
                <div id="${escapeHtml(qrBoxId)}" class="d-inline-flex justify-content-center align-items-center bg-white p-2 rounded-3 border" style="min-width:176px;min-height:176px;"></div>
                <div class="small text-primary fw-bold mt-1">PromptPay QR ${amtText ? `ยอด ${amtText}` : '(ไม่ระบุยอด)'}</div>
            </div>
        `;
    }

    return `
        <div class="border rounded-3 p-2 mb-2 bg-light text-start small">
            ${s.treasurerName ? `<div class="mb-1"><i class="bi bi-person-badge-fill text-primary me-1"></i><b>เหรัญญิก:</b> ${escapeHtml(s.treasurerName)}</div>` : ''}
            ${qrAreaHTML}
            ${(s.bankName || s.accountNo) ? `
                <div class="d-flex justify-content-between align-items-center bg-white rounded-2 p-2 border mt-1 gap-2">
                    <div>
                        <div class="fw-bold text-dark">${escapeHtml(s.bankName || 'ธนาคาร')} ${escapeHtml(s.accountNo || '')}</div>
                        ${s.accountName ? `<div class="text-muted" style="font-size:0.72rem;">ชื่อบัญชี: ${escapeHtml(s.accountName)}</div>` : ''}
                    </div>
                    ${s.accountNo ? `<button type="button" class="btn btn-sm btn-outline-primary rounded-pill py-0 px-2 flex-shrink-0" data-copy="${escapeHtml(s.accountNo)}" onclick="copyTextToClipboard(this.dataset.copy, 'เลขบัญชี')">คัดลอก</button>` : ''}
                </div>
            ` : ''}
            ${s.promptPayId ? `
                <div class="d-flex justify-content-between align-items-center bg-white rounded-2 p-2 border mt-1 gap-2">
                    <div>
                        <div class="text-muted" style="font-size:0.7rem;">พร้อมเพย์ (PromptPay)</div>
                        <div class="fw-bold text-dark">${escapeHtml(s.promptPayId)}</div>
                    </div>
                    <button type="button" class="btn btn-sm btn-outline-primary rounded-pill py-0 px-2 flex-shrink-0" data-copy="${escapeHtml(s.promptPayId)}" onclick="copyTextToClipboard(this.dataset.copy, 'เบอร์/เลขพร้อมเพย์')">คัดลอก</button>
                </div>
            ` : ''}
        </div>
    `;
};

window.renderTreasurerPromptPayQR = function(qrBoxId = 'treasurer-qr-box', amount = 0) {
    const s = tripFinanceSettings || {};
    if (getSafeHttpUrl(s.qrImageUrl) || !s.promptPayId) return; // มีรูปใช้รูปก่อน
    const box = document.getElementById(qrBoxId);
    if (!box) return;
    box.innerHTML = '';

    const payload = generatePromptPayPayload(s.promptPayId, amount);
    if (!payload) {
        box.innerHTML = `<div class="small text-danger p-2">เลขพร้อมเพย์ไม่ถูกต้อง (ต้องมี 10, 13 หรือ 15 หลัก)</div>`;
        return;
    }
    if (typeof QRCode !== 'undefined') {
        new QRCode(box, { text: payload, width: 164, height: 164, correctLevel: QRCode.CorrectLevel.M });
    } else {
        box.innerHTML = `<div class="small text-muted p-2">กรุณาโหลดไลบรารี QR Code หรือใช้ปุ่มคัดลอกเลขพร้อมเพย์ด้านล่าง</div>`;
    }
};

window.openTreasurerInfoModal = function() {
    const s = tripFinanceSettings || {};
    const myFin = getUserFinancials(getCurrentAuthContext().userName);
    const defaultAmt = myFin.netRemain > 0 ? myFin.netRemain : 0;
    Swal.fire({
        title: '🏦 บัญชี / QR โอนเงินกองกลาง',
        html: `
            ${buildTreasurerPayCardHTML(defaultAmt, 'modal-treasurer-qr')}
            ${(!getSafeHttpUrl(s.qrImageUrl) && s.promptPayId) ? `
                <div class="input-group input-group-sm mt-2">
                    <span class="input-group-text">เปลี่ยนยอดใน QR (บาท)</span>
                    <input type="number" id="modal-qr-amount" class="form-control text-end fw-bold" value="${defaultAmt || ''}" placeholder="0">
                    <button class="btn btn-outline-primary" type="button" onclick="renderTreasurerPromptPayQR('modal-treasurer-qr', parseFloat(document.getElementById('modal-qr-amount').value) || 0)">อัปเดต</button>
                </div>
            ` : ''}
        `,
        didOpen: () => renderTreasurerPromptPayQR('modal-treasurer-qr', defaultAmt),
        confirmButtonText: 'ปิด'
    });
};

function getUserFinancials(userName) {
    let totalOwed = 0;         // ส่วนแบ่งรวมเฉพาะกองกลางหลัก (เฉพาะบิลจ่ายจริง)
    let offsetCredit = 0;      // เครดิตหักกลบจากบิลหลักที่ user สำรองจ่าย (โหมด offset และจ่ายจริง)
    let reimbursePending = 0;  // ยอดบิลหลักที่ user สำรองจ่าย (โหมด reimburse และจ่ายจริง) รอกองกลางคืนเงินเต็มจำนวน
    let breakdown = [];
    const subGroups = getSubGroups();
    const subGroupBillIds = new Set();

    expensesData.forEach(exp => {
        const isSubGroup = exp.icon === SUB_GROUP_HEADER_ICON || findMatchingSubGroup(exp, subGroups) !== null;
        if (isSubGroup) subGroupBillIds.add(String(exp.id));

        const meta = !isSubGroup
            ? getMainBillMeta(exp.id)
            : {
                payerName: '',
                reimburseMode: 'fund',
                isReimbursed: false,
                billStage: 'actual',
                splitMode: 'equal',
                depositRefunded: 0,
                depositNote: ''
            };
        const isEstimate = !isSubGroup && meta.billStage === 'estimate';

        const excludedList = Array.isArray(exp.excluded) ? exp.excluded : [];
        let isExcluded = excludedList.includes(userName);
        let owedAmount = 0;

        if (!isExcluded) {
            if (!isSubGroup) {
                // บิลกองกลางหลัก: ถ้าเป็น "จ่ายจริง" ใช้สูตรกลาง 3 แบบ (equal / ratio / exact ปัดเต็มบาท)
                if (!isEstimate) {
                    owedAmount = getMainBillMemberShare(exp, userName, meta);
                }
            } else {
                // บิลกลุ่มย่อย: ใช้สูตรเดิมไม่กระทบของเก่า
                let payingMembersCount = membersData.filter(m => !excludedList.includes(m.name)).length;
                if (payingMembersCount > 0) {
                    owedAmount = Math.ceil(exp.totalAmount / payingMembersCount);
                }
            }
        }

        // บิล "ประมาณการ" จะไม่บวกเข้า totalOwed, offsetCredit หรือ reimbursePending
        if (!isSubGroup && !isEstimate) {
            totalOwed += owedAmount;
            if (meta.payerName === userName) {
                if (meta.reimburseMode === 'offset') {
                    offsetCredit += Number(exp.totalAmount) || 0;
                } else if (meta.reimburseMode === 'reimburse' && !meta.isReimbursed) {
                    reimbursePending += Number(exp.totalAmount) || 0;
                }
            }
        }

        // แยกยอดที่อนุมัติแล้วกับรอตรวจสอบสำหรับบิลนี้
        let paidApprovedForBill = 0;
        let paidPendingForBill = 0;
        transactionsData.forEach(tx => {
            if (tx.billId == exp.id && tx.paidFor === userName) {
                const st = getTxStatusKey(tx);
                if (st === 'approved') paidApprovedForBill += tx.amount;
                else if (st === 'pending') paidPendingForBill += tx.amount;
            }
        });

        breakdown.push({
            billId: exp.id,
            billName: exp.name,
            totalAmount: exp.totalAmount,
            owedAmount: owedAmount,
            paidAmount: paidApprovedForBill,     // เฉพาะสลิปที่อนุมัติแล้ว
            pendingAmount: paidPendingForBill,   // สลิปที่รอตรวจ
            isExcluded: isExcluded || owedAmount === 0,
            isTravel: isSubGroup,
            icon: exp.icon || 'bi-receipt',
            payerName: meta.payerName,
            reimburseMode: meta.reimburseMode,
            isReimbursed: meta.isReimbursed,
            billStage: meta.billStage,
            isEstimate: isEstimate,
            splitMode: meta.splitMode,
            depositRefunded: meta.depositRefunded,
            depositNote: meta.depositNote
        });
    });

    // รวมยอดโอนเข้ากองกลางหลัก (แยกอนุมัติแล้ว vs รอตรวจ และตัดบิลกลุ่มย่อยออก)
    let totalPaid = 0;
    let pendingPaid = 0;
    transactionsData.forEach(tx => {
        if (tx.paidFor === userName && !subGroupBillIds.has(String(tx.billId))) {
            const st = getTxStatusKey(tx);
            if (st === 'approved') totalPaid += tx.amount;
            else if (st === 'pending') pendingPaid += tx.amount;
        }
    });

    const netRemain = totalOwed - totalPaid - offsetCredit;

    return { totalOwed, totalPaid, pendingPaid, offsetCredit, reimbursePending, netRemain, breakdown };
}

// คำนวณหนี้กองกลางที่ยังไม่ถูกจ่าย/ยังไม่รอตรวจ/ยังไม่ถูกหักกลบ (ใช้ในตะกร้าแนบสลิป)
function calculateDebts(payersArray) {
    let debts = [];
    payersArray.forEach(payer => {
        let fin = getUserFinancials(payer);
        let personBills = [];

        fin.breakdown.forEach(billFin => {
            if (!billFin.isExcluded && !billFin.isTravel && !billFin.isEstimate) {
                let remaining = billFin.owedAmount - billFin.paidAmount - billFin.pendingAmount;
                if (remaining > 0) {
                    personBills.push({
                        billId: billFin.billId,
                        billName: billFin.billName,
                        paidFor: payer,
                        remaining: remaining,
                        allocated: 0,
                        isSelfOffset: billFin.reimburseMode === 'offset' && billFin.payerName === payer
                    });
                }
            }
        });

        // นำเครดิตหักกลบ (offsetCredit) ไปลดหนี้กองกลางอัตโนมัติ (เริ่มจากบิลที่ตัวเองจ่ายก่อน)
        let creditLeft = fin.offsetCredit;
        if (creditLeft > 0) {
            personBills.sort((a, b) => (b.isSelfOffset ? 1 : 0) - (a.isSelfOffset ? 1 : 0));
            personBills.forEach(b => {
                if (creditLeft <= 0) return;
                const deduct = Math.min(b.remaining, creditLeft);
                b.remaining -= deduct;
                creditLeft -= deduct;
            });
        }

        personBills.forEach(b => {
            if (b.remaining > 0) {
                debts.push({
                    billId: b.billId,
                    billName: b.billName,
                    paidFor: b.paidFor,
                    remaining: b.remaining,
                    allocated: 0
                });
            }
        });
    });
    return debts;
}

// คืนค่า Set ของ billId บิลกองกลางหลักที่ userName เป็นคนสำรองจ่าย
function getMyMainPayerBillIds(userName) {
    const subGroupBillIds = getSubGroupBillIdsSet();
    const ids = new Set();
    expensesData.forEach(exp => {
        if (subGroupBillIds.has(String(exp.id))) return;
        const meta = getMainBillMeta(exp.id);
        if (meta.reimburseMode !== 'fund' && meta.payerName === userName) {
            ids.add(String(exp.id));
        }
    });
    return ids;
}

// คำนวณสถานะการจ่ายของสมาชิก 1 คนต่อ 1 บิลหลัก (แยกระหว่างสลิปกับติ๊กมือ)
function getMainBillMemberPayState(billId, memberName) {
    let paidApproved = 0;
    let paidPending = 0;
    let hasManualTx = false;
    let hasApprovedSlipTx = false;

    transactionsData.forEach(tx => {
        if (Number(tx.billId) !== Number(billId) || tx.paidFor !== memberName) return;
        const st = getTxStatusKey(tx);
        const isManual = String(tx.slipUrl || '').trim() === 'MANUAL';
        const amt = Number(tx.amount) || 0;
        if (st === 'approved') {
            paidApproved += amt;
            if (isManual) hasManualTx = true;
            else hasApprovedSlipTx = true;
        } else if (st === 'pending') {
            paidPending += amt;
        }
    });

    return { paidApproved, paidPending, hasManualTx, hasApprovedSlipTx };
}

// จัดกลุ่มสลิปอัปโหลดจริงใน Transactions (ไม่นำรายการติ๊กมือ MANUAL มาปน)
function getGroupedSlips() {
    const subGroupBillIds = getSubGroupBillIdsSet();
    const groupsMap = {};

    transactionsData.forEach(tx => {
        if (subGroupBillIds.has(String(tx.billId))) return;
        if (String(tx.slipUrl || '').trim() === 'MANUAL') return; // ข้ามรายการติ๊กจ่ายด้วยมือ

        const rawTxId = String(tx.txId || '');
        const groupKey = rawTxId.includes('-') ? rawTxId.split('-')[0] : (rawTxId || String(tx.slipUrl || Math.random()));
        if (!groupsMap[groupKey]) {
            groupsMap[groupKey] = {
                groupKey,
                timestamp: String(tx.timestamp || ''),
                transferBy: String(tx.transferBy || ''),
                slipUrl: String(tx.slipUrl || ''),
                statusKey: getTxStatusKey(tx),
                statusLabel: String(tx.status || 'รอตรวจสอบ'),
                totalAmount: 0,
                txIds: [],
                items: []
            };
        }
        const g = groupsMap[groupKey];
        const stKey = getTxStatusKey(tx);
        g.totalAmount += Number(tx.amount) || 0;
        g.txIds.push(rawTxId);
        const expObj = expensesData.find(e => e.id == tx.billId);
        g.items.push({
            txId: rawTxId,
            billId: String(tx.billId),
            paidFor: String(tx.paidFor || ''),
            billName: expObj ? expObj.name : `บิล #${tx.billId}`,
            amount: Number(tx.amount) || 0,
            statusKey: stKey,
            statusLabel: String(tx.status || 'รอตรวจสอบ')
        });
        if (stKey === 'pending') {
            g.statusKey = 'pending';
            g.statusLabel = 'รอตรวจสอบ';
        }
    });

    return Object.values(groupsMap).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

// คำนวณตัวเลขกล่อง "กระเป๋าเงินกองกลาง"
function calculateMainFundCashflow(membersWithFin) {
    const subGroupBillIds = getSubGroupBillIdsSet();
    let cashInApproved = 0;
    let cashInPending = 0;

    transactionsData.forEach(tx => {
        if (subGroupBillIds.has(String(tx.billId))) return;
        const st = getTxStatusKey(tx);
        if (st === 'approved') cashInApproved += Number(tx.amount) || 0;
        else if (st === 'pending') cashInPending += Number(tx.amount) || 0;
    });

    let cashOutFund = 0;           // จ่ายออกจริงแล้ว (จ่ายจากกองกลาง + เบิกคืนเต็มจำนวนที่ติ๊กคืนแล้ว)
    let pendingReimburseTotal = 0; // บิล reimburse ที่ยังไม่ติ๊กคืนเงิน
    let offsetTotal = 0;           // ยอดรวมบิล offset ทั้งหมด
    let depositRefundTotal = 0;    // ยอดคืนเงินประกันที่บวกกลับเข้ากระเป๋ากองกลาง (แบบ B)
    let hasDepositOut = false;

    expensesData.forEach(exp => {
        if (subGroupBillIds.has(String(exp.id))) return;
        const meta = getMainBillMeta(exp.id);
        if (meta.billStage === 'estimate') return; // ไม่นับบิลประมาณการในกระเป๋าเงินจริง

        const amt = Number(exp.totalAmount) || 0;
        if (meta.reimburseMode === 'fund') {
            cashOutFund += amt;
            if (exp.icon === 'bi-shield-check' && amt > 0) hasDepositOut = true;
        } else if (meta.reimburseMode === 'reimburse') {
            if (meta.isReimbursed) {
                cashOutFund += amt;
                if (exp.icon === 'bi-shield-check' && amt > 0) hasDepositOut = true;
            } else {
                pendingReimburseTotal += amt;
            }
        } else if (meta.reimburseMode === 'offset') {
            offsetTotal += amt;
        }

        // คืนเงินประกันแบบ B: บวกยอดที่ได้คืนกลับเข้ากระเป๋าเงินกองกลางทุกโหมด
        if (exp.icon === 'bi-shield-check' && meta.depositRefunded > 0) {
            depositRefundTotal += meta.depositRefunded;
        }
    });

    // ยอดส่วนเกินรอทอนให้สมาชิก (เช่น หักกลบมากกว่าส่วนแบ่งตัวเอง หรือโอนเกิน)
    let pendingOverpaidRefund = 0;
    membersWithFin.forEach(item => {
        if (item.fin.netRemain < 0) {
            pendingOverpaidRefund += Math.abs(item.fin.netRemain);
        }
    });

    const pendingSlipCount = getGroupedSlips().filter(g => g.statusKey === 'pending').length;
    const cashBalance = cashInApproved + depositRefundTotal - cashOutFund;

    return {
        cashInApproved,
        cashInPending,
        cashOutFund,
        cashBalance,
        depositRefundTotal,
        pendingReimburseTotal,
        offsetTotal,
        pendingOverpaidRefund,
        pendingSlipCount,
        hasDepositOut
    };
}

// =========================================================
// 📊 คำนวณยอดบิลกลุ่มย่อยทั้งทริป (แยกตรงๆ + รองรับยอดค้างรับคืน)
// =========================================================
function isSubBillMemberPaid(billId, memberName) {
    return subGroupPaymentsData.some(
        p => Number(p.billId) === Number(billId) && p.memberName === memberName && p.isPaid === true
    );
}

function getEmptySubLedger() {
    return {
        totalShare: 0,       // ส่วนแบ่งทั้งหมดในกลุ่มย่อย (รวมบิลที่ตัวเองสำรองจ่าย)
        paidShare: 0,        // ส่วนแบ่งที่จ่ายแล้ว (รวมส่วนของตัวเองในบิลที่จ่ายแทน)
        remainTotal: 0,      // ค้างจ่ายให้เพื่อนรวม
        owedByPayer: {},     // { ชื่อผู้สำรองจ่าย: ยอดที่ยังต้องโอนให้คนนั้น }
        receivableTotal: 0,  // เพื่อนยังติดเราอยู่รวม
        receivableByMember: {} // { ชื่อเพื่อน: ยอดที่เพื่อนยังค้างเรา }
    };
}

function calculateAllSubGroupLedger() {
    const ledger = {};
    const ensure = (name) => {
        if (!ledger[name]) ledger[name] = getEmptySubLedger();
        return ledger[name];
    };

    membersData.forEach(m => ensure(m.name));

    const allGroups = getSubGroups();
    const billsMeta = {}; // billId -> { group, item, crewMembers, perPerson, paidCount, unpaidCount, unpaidAmount }
    const groupStats = {}; // groupId -> { totalAmount, perPersonTotal, bills: [] }
    let subTripTotal = 0;

    allGroups.forEach(group => {
        const crewMembers = membersData.filter(m => m.isActive && !group.excluded.includes(m.name));
        const crewCount = crewMembers.length;
        const groupBills = expensesData
            .filter(e => e.icon !== SUB_GROUP_HEADER_ICON && String(e.name || '').indexOf(`[${group.cleanName}] `) === 0)
            .map(e => parseSubBillItem(e, group.cleanName));

        let gTotal = 0;
        let gPerPersonTotal = 0;

        groupBills.forEach(item => {
            gTotal += item.totalAmount;
            subTripTotal += item.totalAmount;
            const perPerson = crewCount > 0 ? Math.ceil(item.totalAmount / crewCount) : 0;
            gPerPersonTotal += perPerson;

            const payerKey = item.payer || 'ไม่ระบุผู้สำรองจ่าย';
            let paidCount = 0;
            let unpaidCount = 0;
            let unpaidAmount = 0;

            crewMembers.forEach(m => {
                const memLedger = ensure(m.name);
                memLedger.totalShare += perPerson;

                if (item.payer && m.name === item.payer) {
                    // ส่วนของคนสำรองจ่ายเอง ถือว่าจ่ายเรียบร้อยแล้ว
                    memLedger.paidShare += perPerson;
                } else {
                    const paid = isSubBillMemberPaid(item.id, m.name);
                    if (paid) {
                        memLedger.paidShare += perPerson;
                        paidCount++;
                    } else {
                        memLedger.remainTotal += perPerson;
                        memLedger.owedByPayer[payerKey] = (memLedger.owedByPayer[payerKey] || 0) + perPerson;
                        unpaidCount++;
                        unpaidAmount += perPerson;

                        if (item.payer) {
                            const payerLedger = ensure(item.payer);
                            payerLedger.receivableTotal += perPerson;
                            payerLedger.receivableByMember[m.name] = (payerLedger.receivableByMember[m.name] || 0) + perPerson;
                        }
                    }
                }
            });

            billsMeta[item.id] = {
                group,
                item,
                crewMembers,
                perPerson,
                paidCount,
                unpaidCount,
                unpaidAmount
            };
        });

        groupStats[group.id] = {
            totalAmount: gTotal,
            perPersonTotal: gPerPersonTotal,
            bills: groupBills
        };
    });

    return { ledger, billsMeta, groupStats, subTripTotal, allGroups };
}

// =========================================================
// 🎨 ฟังก์ชันวาดหน้าจอหลักกองกลาง (Render UI)
// =========================================================
function renderFundData() {
    const { userName, myUserObj, isAdmin, isTreasurer, isFinanceManager, treasurerName } = getCurrentAuthContext();
    const myFin = getUserFinancials(userName);
    const subCalc = calculateAllSubGroupLedger();
    const mySub = subCalc.ledger[userName] || getEmptySubLedger();

    // เตรียมข้อมูลการเงินของสมาชิกทุกคนล่วงหน้า (ใช้ทั้ง cashflow และ member list)
    let membersWithFin = membersData.map(member => ({
        info: member,
        fin: getUserFinancials(member.name),
        sub: subCalc.ledger[member.name] || getEmptySubLedger()
    }));
    const cashflow = calculateMainFundCashflow(membersWithFin);

    document.getElementById('fund-last-update').textContent = fundMetaData.lastUpdated;
    document.getElementById('fund-due-date').textContent = fundMetaData.nextDueDate;

    if (typeof window.updateFundDeadline === 'function') {
        window.updateFundDeadline();
    }

    // ยอดกองกลางหลัก (หักทั้งสลิปอนุมัติแล้ว + เครดิตหักกลบจากบิล offset)
    const mainRemainRaw = myFin.netRemain;
    const mainOverpaid = mainRemainRaw < 0 ? Math.abs(mainRemainRaw) : 0;
    const mainRemainDue = mainRemainRaw > 0 ? mainRemainRaw : 0;
    const myMainSettled = myFin.totalPaid + myFin.offsetCredit;

    // ยอดรวม (กองกลาง + กลุ่มย่อย)
    const totalAll = myFin.totalOwed + mySub.totalShare;
    const paidAll = myMainSettled + mySub.paidShare;
    const totalRemainAll = mainRemainDue + mySub.remainTotal;
    const progress = totalAll > 0 ? Math.min(100, (paidAll / totalAll) * 100) : 0;

    // --- 1. จัดการการ์ดสรุปส่วนตัว (ด้านบน) ---
    const remainEl = document.getElementById('fund-personal-remain');
    const remainLabelEl = document.getElementById('fund-personal-remain-label');
    const breakdownBox = document.getElementById('fund-personal-breakdown');

    document.getElementById('fund-user-name').textContent = userName;
    document.getElementById('fund-personal-total').textContent = totalAll.toLocaleString();
    remainEl.classList.remove('fs-4');

    if (!myUserObj.isActive) {
        remainEl.textContent = "ไม่ได้ไปทริปนี้";
        remainEl.classList.add('fs-4');
        if (remainLabelEl) remainLabelEl.textContent = "";
        document.getElementById('fund-personal-progress').style.width = `0%`;
        document.getElementById('fund-personal-paid').textContent = "0";
        if (breakdownBox) breakdownBox.classList.add('d-none');
    } else {
        document.getElementById('fund-personal-paid').textContent = paidAll.toLocaleString();
        document.getElementById('fund-personal-progress').style.width = `${progress}%`;

        if (totalRemainAll === 0 && mainOverpaid > 0) {
            remainEl.textContent = `ได้คืน ฿${mainOverpaid.toLocaleString()}`;
            if (remainLabelEl) remainLabelEl.textContent = "เคลียร์บิลทั้งหมดแล้ว (มีเงินกองกลางรอทอน/คืน)";
        } else if (totalRemainAll === 0 && totalAll > 0) {
            remainEl.textContent = "฿0 (ครบแล้ว)";
            if (remainLabelEl) remainLabelEl.textContent = "จ่ายครบทั้งกองกลางและกลุ่มย่อยแล้ว 🎉";
        } else {
            remainEl.textContent = `฿${totalRemainAll.toLocaleString()}`;
            if (remainLabelEl) remainLabelEl.textContent = "ค้างชำระรวม (กองกลาง + กลุ่มย่อย)";
        }

        if (breakdownBox) {
            let boxHTML = `
                <div class="row g-2 text-center">
                    <div class="col-6 border-end">
                        <div class="text-muted" style="font-size: 0.72rem;">กองกลางค้าง</div>
                        <div class="fw-bold ${mainOverpaid > 0 ? 'text-info' : (mainRemainDue > 0 ? 'text-danger' : 'text-success')}">
                            ${mainOverpaid > 0 ? `ได้คืน ฿${mainOverpaid.toLocaleString()}` : `฿${mainRemainDue.toLocaleString()}`}
                        </div>
                    </div>
                    <div class="col-6">
                        <div class="text-muted" style="font-size: 0.72rem;">กลุ่มย่อยค้าง</div>
                        <div class="fw-bold ${mySub.remainTotal > 0 ? 'text-danger' : 'text-success'}">
                            ฿${mySub.remainTotal.toLocaleString()}
                        </div>
                    </div>
                </div>
            `;

            // แสดงรายละเอียดหักกลบ / สลิปรอตรวจ / ยอดรอเบิกคืนเต็มจำนวน ของกองกลางหลัก
            let mainNotes = '';
            if (myFin.offsetCredit > 0) {
                mainNotes += `
                    <div class="d-flex justify-content-between align-items-center small py-1 text-success">
                        <span><i class="bi bi-arrow-left-right me-1"></i>หักกลบจากที่สำรองจ่ายกองกลาง</span>
                        <span class="fw-bold">-฿${myFin.offsetCredit.toLocaleString()}</span>
                    </div>
                `;
            }
            if (myFin.pendingPaid > 0) {
                mainNotes += `
                    <div class="d-flex justify-content-between align-items-center small py-1 text-warning-emphasis">
                        <span><i class="bi bi-hourglass-split me-1"></i>สลิปกองกลางรอแอดมินตรวจ</span>
                        <span class="fw-bold">฿${myFin.pendingPaid.toLocaleString()}</span>
                    </div>
                `;
            }
            if (myFin.reimbursePending > 0) {
                mainNotes += `
                    <div class="d-flex justify-content-between align-items-center small py-1 text-primary">
                        <span><i class="bi bi-wallet2 me-1"></i>รอกองกลางคืนเงินให้คุณ (เต็มจำนวน)</span>
                        <span class="fw-bold">฿${myFin.reimbursePending.toLocaleString()}</span>
                    </div>
                `;
            }
            if (mainNotes) {
                boxHTML += `<div class="mt-2 pt-2 border-top">${mainNotes}</div>`;
            }

            const owedEntries = Object.entries(mySub.owedByPayer);
            if (owedEntries.length > 0) {
                const oweRows = owedEntries
                    .sort((a, b) => b[1] - a[1])
                    .map(([payer, amt]) => `
                        <div class="d-flex justify-content-between align-items-center small py-1">
                            <span><i class="bi bi-arrow-right-circle text-danger me-1"></i>จ่ายให้ <b>${escapeHtml(payer)}</b></span>
                            <span class="fw-bold text-danger">฿${amt.toLocaleString()}</span>
                        </div>
                    `).join('');
                boxHTML += `
                    <div class="mt-2 pt-2 border-top">
                        <div class="small fw-bold text-secondary mb-1">ยอดบิลย่อยที่คุณต้องโอนนอกรอบ</div>
                        ${oweRows}
                    </div>
                `;
            }

            const recvEntries = Object.entries(mySub.receivableByMember);
            if (recvEntries.length > 0) {
                const recvRows = recvEntries
                    .sort((a, b) => b[1] - a[1])
                    .map(([memName, amt]) => `
                        <div class="d-flex justify-content-between align-items-center small py-1">
                            <span><i class="bi bi-cash-coin text-primary me-1"></i>${escapeHtml(memName)}</span>
                            <span class="fw-bold text-primary">฿${amt.toLocaleString()}</span>
                        </div>
                    `).join('');
                boxHTML += `
                    <div class="mt-2 pt-2 border-top">
                        <div class="d-flex justify-content-between align-items-center small fw-bold text-primary mb-1">
                            <span>เพื่อนยังติดคุณอยู่ (บิลย่อย)</span>
                            <span>฿${mySub.receivableTotal.toLocaleString()}</span>
                        </div>
                        ${recvRows}
                    </div>
                `;
            }

            breakdownBox.innerHTML = boxHTML;
            breakdownBox.classList.remove('d-none');
        }
    }

    const card = document.getElementById('fund-personal-card');
    if (!myUserObj.isActive) {
        card.style.background = 'linear-gradient(135deg, #6c757d, #adb5bd)';
    } else if (totalRemainAll === 0 && (totalAll > 0 || mainOverpaid > 0)) {
        card.style.background = 'linear-gradient(135deg, #28a745, #85e09b)';
    } else {
        card.style.background = 'linear-gradient(135deg, var(--color-4), #f8cdda)';
    }

    // --- 2.0 วาดกล่องกระเป๋าเงินกองกลาง + แถบเหรัญญิก/ตรวจสลิป/คำขอเบิก ---
    const myPayerBillIds = getMyMainPayerBillIds(userName);
    const canReviewAnySlip = isFinanceManager || myPayerBillIds.size > 0;
    const scopedPendingSlipCount = getGroupedSlips().filter(s => {
        if (isFinanceManager) return s.statusKey === 'pending';
        const myRows = s.items.filter(it => myPayerBillIds.has(String(it.billId)));
        return myRows.some(it => it.statusKey === 'pending');
    }).length;
    const pendingReqCount = expenseRequestsData.filter(r => r.status === 'รออนุมัติ').length;
    const myPendingReqCount = expenseRequestsData.filter(r => r.requesterName === userName && r.status === 'รออนุมัติ').length;
    const hasPayInfo = tripFinanceSettings && (tripFinanceSettings.bankName || tripFinanceSettings.accountNo || tripFinanceSettings.promptPayId || tripFinanceSettings.qrImageUrl);

    const cashflowEl = document.getElementById('fund-cashflow-card');
    if (cashflowEl) {
        const slipLabel = isFinanceManager ? 'ตรวจสลิป' : 'ตรวจสลิปบิลของฉัน';
        const slipBtnHTML = canReviewAnySlip ? `
            <button type="button" class="btn btn-sm ${scopedPendingSlipCount > 0 ? 'btn-warning text-dark' : 'btn-outline-secondary'} rounded-pill px-2 shadow-sm fw-bold" style="font-size:0.72rem;" onclick="openSlipReviewModal('pending', null)">
                <i class="bi bi-patch-check me-1"></i>${slipLabel}${scopedPendingSlipCount > 0 ? ` (${scopedPendingSlipCount})` : ''}
            </button>
        ` : '';

        const reqReviewBtnHTML = isFinanceManager ? `
            <button type="button" class="btn btn-sm ${pendingReqCount > 0 ? 'btn-primary text-white' : 'btn-outline-primary'} rounded-pill px-2 shadow-sm fw-bold" style="font-size:0.72rem;" onclick="openExpenseRequestReviewModal('pending')">
                <i class="bi bi-inbox-fill me-1"></i>คำขอเบิก${pendingReqCount > 0 ? ` (${pendingReqCount})` : ''}
            </button>
        ` : '';

        const myReqBtnHTML = (myUserObj.isActive) ? `
            <button type="button" class="btn btn-sm btn-outline-success rounded-pill px-2 shadow-sm" style="font-size:0.72rem;" onclick="openExpenseRequestModal()">
                <i class="bi bi-send-plus me-1"></i>ส่งบิลขอเบิก
            </button>
            ${(!isFinanceManager && myPendingReqCount > 0) ? `
                <button type="button" class="btn btn-sm btn-light border rounded-pill px-2" style="font-size:0.72rem;" onclick="openMyExpenseRequestsModal()">
                    คำขอของฉัน (${myPendingReqCount})
                </button>
            ` : ''}
        ` : '';

        const qrInfoBtnHTML = hasPayInfo ? `
            <button type="button" class="btn btn-sm btn-outline-info rounded-pill px-2" style="font-size:0.72rem;" onclick="openTreasurerInfoModal()">
                <i class="bi bi-qr-code me-1"></i>บัญชี/QR
            </button>
        ` : '';

        const treasurerSettingBtnHTML = isAdmin ? `
            <button type="button" class="btn btn-sm btn-outline-dark rounded-pill px-2" style="font-size:0.72rem;" onclick="openTreasurerSettingsModal()">
                <i class="bi bi-person-gear me-1"></i>ตั้งเหรัญญิก
            </button>
        ` : '';

        let extraRowHTML = '';
        if (cashflow.cashInPending > 0 || cashflow.pendingReimburseTotal > 0 || cashflow.pendingOverpaidRefund > 0 || (cashflow.depositRefundTotal || 0) > 0) {
            extraRowHTML = `
                <div class="d-flex flex-wrap gap-2 mt-2 pt-2 border-top" style="font-size: 0.72rem;">
                    ${cashflow.cashInPending > 0 ? `<span class="badge bg-warning-subtle text-warning-emphasis rounded-pill"><i class="bi bi-hourglass-split me-1"></i>สลิปรอตรวจ ฿${cashflow.cashInPending.toLocaleString()}</span>` : ''}
                    ${cashflow.pendingReimburseTotal > 0 ? `<span class="badge bg-danger-subtle text-danger rounded-pill"><i class="bi bi-person-up me-1"></i>รอเบิกคืนเต็มจำนวน ฿${cashflow.pendingReimburseTotal.toLocaleString()}</span>` : ''}
                    ${cashflow.pendingOverpaidRefund > 0 ? `<span class="badge bg-info-subtle text-info rounded-pill"><i class="bi bi-arrow-return-left me-1"></i>รอทอนส่วนต่าง/หักกลบ ฿${cashflow.pendingOverpaidRefund.toLocaleString()}</span>` : ''}
                    ${(cashflow.depositRefundTotal || 0) > 0 ? `<span class="badge bg-success-subtle text-success rounded-pill"><i class="bi bi-shield-check me-1"></i>คืนเงินประกัน +฿${cashflow.depositRefundTotal.toLocaleString()}</span>` : ''}
                </div>
            `;
        }

        cashflowEl.innerHTML = `
            <div class="p-3 rounded-3 border" style="background: #f8f9ff;">
                <div class="d-flex justify-content-between align-items-center mb-2 gap-2 flex-wrap">
                    <div>
                        <div class="fw-bold small text-dark"><i class="bi bi-safe2-fill text-primary me-1"></i>กระเป๋าเงินกองกลาง</div>
                        ${treasurerName ? `<div class="text-muted" style="font-size:0.68rem;">เหรัญญิก: <b class="text-primary">${escapeHtml(treasurerName)}</b>${isTreasurer ? ' (คุณ)' : ''}</div>` : ''}
                    </div>
                    <div class="d-flex flex-wrap gap-1">
                        ${slipBtnHTML}
                        ${reqReviewBtnHTML}
                    </div>
                </div>
                <div class="row g-2 text-center">
                    <div class="col-4">
                        <div class="bg-white rounded-2 p-2 border h-100">
                            <div class="text-muted" style="font-size: 0.66rem;">รับเข้า (ยืนยัน)</div>
                            <div class="fw-bold text-success small">฿${cashflow.cashInApproved.toLocaleString()}</div>
                        </div>
                    </div>
                    <div class="col-4">
                        <div class="bg-white rounded-2 p-2 border h-100">
                            <div class="text-muted" style="font-size: 0.66rem;">จ่ายออกแล้ว${cashflow.hasDepositOut ? '*' : ''}</div>
                            <div class="fw-bold text-danger small">฿${cashflow.cashOutFund.toLocaleString()}</div>
                        </div>
                    </div>
                    <div class="col-4">
                        <div class="bg-white rounded-2 p-2 border h-100">
                            <div class="text-muted" style="font-size: 0.66rem;">คงเหลือในมือ</div>
                            <div class="fw-bold ${cashflow.cashBalance >= 0 ? 'text-primary' : 'text-danger'} small">฿${cashflow.cashBalance.toLocaleString()}</div>
                        </div>
                    </div>
                </div>
                ${extraRowHTML}
                <div class="d-flex flex-wrap gap-1 mt-2 pt-2 border-top">
                    ${myReqBtnHTML}
                    ${qrInfoBtnHTML}
                    ${treasurerSettingBtnHTML}
                </div>
                ${cashflow.hasDepositOut ? `<div class="text-muted mt-1" style="font-size:0.65rem;">*รวมเงินประกันที่จ่ายออกไปแล้ว (หากได้คืนให้กดปุ่ม "บันทึกคืนเงินประกัน" บนบิล ยอดจะบวกกลับเข้ากระเป๋าคงเหลือ)</div>` : ''}
            </div>
        `;
    }

    // --- 2. วาดบิลรายละเอียด Breakdown ---
    const expenseListMain = document.getElementById('fund-expense-list-main');
    const expenseListTravel = document.getElementById('fund-expense-list-travel');

    let mainTripTotal = 0;

    // 2.1 วาดบิลกองกลางหลัก (รองรับสิทธิ์คนสำรองจ่าย + เฟส 2B: ประมาณการ / หาร 3 แบบ / คืนเงินประกัน)
    let htmlMain = "";
    myFin.breakdown.filter(exp => !exp.isTravel).forEach(exp => {
        const meta2b = getMainBillMeta(exp.billId);
        const isEstimateBill = meta2b.billStage === 'estimate';
        const stageBadgeHTML = isEstimateBill
            ? `<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle rounded-pill ms-1" style="font-size:0.62rem;">ประมาณการ</span>`
            : '';
        const splitBadgeHTML = meta2b.splitMode === 'ratio'
            ? `<span class="badge bg-info-subtle text-info-emphasis rounded-pill ms-1" style="font-size:0.62rem;">ตามสัดส่วน</span>`
            : (meta2b.splitMode === 'exact'
                ? `<span class="badge bg-primary-subtle text-primary rounded-pill ms-1" style="font-size:0.62rem;">ระบุยอดรายคน</span>`
                : '');

        if (exp.icon !== 'bi-shield-check' && !isEstimateBill) {
            mainTripTotal += exp.totalAmount;
        }

        let statusText = "";
        let colorClass = "text-dark";
        let amountText = `฿${exp.owedAmount.toLocaleString()}`;
        const currentExpObj = expensesData.find(e => e.id == exp.billId);
        const payingMembers = currentExpObj ? membersData.filter(m => !currentExpObj.excluded.includes(m.name)) : [];
        const payingCount = payingMembers.length;
        const shareMap = (currentExpObj && !isEstimateBill) ? getMainBillShares(currentExpObj, meta2b) : {};

        const isBillPayer = exp.reimburseMode !== 'fund' && exp.payerName !== '' && exp.payerName === userName;
        const canEditBill = isFinanceManager || isBillPayer;
        const canManageBillPay = isFinanceManager || isBillPayer;
        const metaRaw = mainBillMetaData.find(m => Number(m.billId) === Number(exp.billId));

        if (exp.isExcluded) {
            statusText = `<span class="badge bg-light text-secondary rounded-pill">ไม่ได้หาร</span>`;
            colorClass = "text-muted"; amountText = "฿0";
        } else if (exp.paidAmount >= exp.owedAmount && exp.owedAmount > 0) {
            statusText = `<span class="badge bg-success-subtle text-success rounded-pill">จ่ายแล้ว</span>`;
        } else if (exp.paidAmount + exp.pendingAmount >= exp.owedAmount && exp.pendingAmount > 0) {
            statusText = `<span class="badge bg-warning-subtle text-warning-emphasis rounded-pill">รอตรวจสลิป</span>`;
        } else {
            statusText = `<span class="badge bg-secondary-subtle text-secondary rounded-pill">หาร ${payingCount} คน</span>`;
        }

        // สรุปความคืบหน้าการเก็บเงินของบิลนี้ + ป้ายคนสำรองจ่าย
        let payerMetaHTML = '';
        if (exp.reimburseMode === 'offset' && exp.payerName) {
            payerMetaHTML = `
                <div class="mt-1">
                    <span class="badge bg-info-subtle text-info-emphasis rounded-pill fw-normal" style="font-size: 0.68rem;">
                        <i class="bi bi-arrow-left-right me-1"></i>สำรองจ่ายโดย ${escapeHtml(exp.payerName)} (หักกลบยอด)
                    </span>
                </div>
            `;
        } else if (exp.reimburseMode === 'reimburse' && exp.payerName) {
            const isBusy = __mainReimbInFlight.has(String(exp.billId));
            if (!isEstimateBill && (isFinanceManager || isBillPayer)) {
                const btnStyle = exp.isReimbursed ? 'btn-success text-white' : 'btn-outline-danger bg-white';
                const iconHtml = isBusy
                    ? `<span class="spinner-border spinner-border-sm me-1" style="width:0.65rem;height:0.65rem;"></span>`
                    : `<i class="bi ${exp.isReimbursed ? 'bi-check-square-fill' : 'bi-square'} me-1"></i>`;
                const pendingLabel = isBillPayer && !isFinanceManager
                    ? `รอรับคืน ฿${exp.totalAmount.toLocaleString()}`
                    : `รอคืน ฿${exp.totalAmount.toLocaleString()}`;
                const doneBy = (exp.isReimbursed && metaRaw && metaRaw.updatedBy) ? ` (${escapeHtml(metaRaw.updatedBy)})` : '';
                payerMetaHTML = `
                    <div class="mt-1 d-flex flex-wrap align-items-center gap-1">
                        <span class="badge bg-light text-dark border rounded-pill fw-normal" style="font-size: 0.68rem;">
                            <i class="bi bi-person-fill me-1"></i>สำรองจ่ายโดย ${escapeHtml(exp.payerName)}
                        </span>
                        <button type="button"
                            class="btn btn-sm ${btnStyle} rounded-pill px-2 py-0 d-inline-flex align-items-center"
                            style="font-size: 0.68rem; height: 22px;"
                            data-bill-id="${exp.billId}"
                            data-next-reimbursed="${!exp.isReimbursed}"
                            ${isBusy ? 'disabled' : ''}
                            onclick="handleToggleMainReimburse(this)">
                            ${iconHtml}${exp.isReimbursed ? `คืนเงินแล้ว${doneBy}` : pendingLabel}
                        </button>
                    </div>
                `;
            } else {
                const badgeCls = isEstimateBill
                    ? 'bg-light text-muted border'
                    : (exp.isReimbursed
                        ? 'bg-success-subtle text-success border border-success-subtle'
                        : 'bg-danger-subtle text-danger border border-danger-subtle');
                const statusLabel = isEstimateBill
                    ? 'รอเปลี่ยนเป็นจ่ายจริง'
                    : (exp.isReimbursed ? 'คืนเงินแล้ว' : 'รอคืนเต็มจำนวน');
                payerMetaHTML = `
                    <div class="mt-1">
                        <span class="badge ${badgeCls} rounded-pill fw-normal" style="font-size: 0.68rem;">
                            <i class="bi ${isEstimateBill ? 'bi-clock-history' : (exp.isReimbursed ? 'bi-check-circle-fill' : 'bi-clock')} me-1"></i>สำรองจ่ายโดย ${escapeHtml(exp.payerName)} • ${statusLabel}
                        </span>
                    </div>
                `;
            }
        }

        // คำนวณยอดเก็บเงินของบิลสำหรับปุ่มพับ/ขยายเช็กลิสต์ (ข้ามบิลประมาณการ)
        let checklistSectionHTML = '';
        if (!isEstimateBill && payingMembers.length > 0 && exp.totalAmount > 0) {
            let paidCount = 0;
            let pendingCount = 0;
            let unpaidCount = 0;
            let unpaidTotal = 0;

            const pillsHTML = payingMembers.map(m => {
                const memberOwed = shareMap[m.name] || 0;
                const cancelTag = !m.isActive ? ' (ยกเลิก)' : '';

                // กรณีโหมด ratio/exact แล้วคนนี้ถูกกำหนดส่วนแบ่งเป็น 0 บาท
                if (memberOwed === 0) {
                    paidCount++;
                    return `
                        <span class="badge bg-light text-secondary border rounded-pill px-2 py-1 fw-normal" style="font-size: 0.7rem;">
                            ${escapeHtml(m.name)}${cancelTag} (฿0)
                        </span>
                    `;
                }

                // โหมด offset: ส่วนของคนสำรองจ่ายเองหักกลบอัตโนมัติ
                if (exp.reimburseMode === 'offset' && m.name === exp.payerName) {
                    paidCount++;
                    return `
                        <span class="badge bg-info-subtle text-info-emphasis border border-info-subtle rounded-pill px-2 py-1 fw-normal" style="font-size: 0.7rem;">
                            <i class="bi bi-wallet2 me-1"></i>${escapeHtml(m.name)}${cancelTag} (หักกลบแล้ว)
                        </span>
                    `;
                }

                const st = getMainBillMemberPayState(exp.billId, m.name);
                const remainForBill = Math.max(0, memberOwed - st.paidApproved);
                const remainUnclaimed = Math.max(0, memberOwed - st.paidApproved - st.paidPending);
                const inFlightKey = `${exp.billId}::${m.name}`;
                const isBusy = __mainPayTickInFlight.has(inFlightKey);

                if (remainForBill === 0) {
                    paidCount++;
                    if (canManageBillPay) {
                        if (st.hasManualTx) {
                            const iconHtml = isBusy
                                ? `<span class="spinner-border spinner-border-sm me-1" style="width:0.65rem;height:0.65rem;"></span>`
                                : `<i class="bi bi-check-square-fill me-1"></i>`;
                            return `
                                <button type="button"
                                    class="btn btn-sm btn-success text-white shadow-sm rounded-pill px-2 py-0 d-inline-flex align-items-center"
                                    style="font-size: 0.7rem; height: 24px;"
                                    title="คลิกเพื่อยกเลิกการติ๊กจ่ายด้วยมือ"
                                    data-bill-id="${exp.billId}"
                                    data-member="${escapeHtml(m.name)}"
                                    data-next-paid="false"
                                    ${isBusy ? 'disabled' : ''}
                                    onclick="handleToggleMainMemberPaid(this)">
                                    ${iconHtml}${escapeHtml(m.name)}${cancelTag} (ติ๊กแล้ว)
                                </button>
                            `;
                        }
                        return `
                            <span class="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-2 py-1 fw-normal" style="font-size: 0.7rem; cursor:pointer;"
                                title="จ่ายผ่านสลิปแล้ว กดเพื่อดูในคิวตรวจสลิป"
                                onclick="openSlipReviewModal('approved', ${exp.billId})">
                                <i class="bi bi-check-circle-fill me-1"></i>${escapeHtml(m.name)}${cancelTag} (สลิป)
                            </span>
                        `;
                    }
                    return `
                        <span class="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-2 py-1 fw-normal" style="font-size: 0.7rem;">
                            <i class="bi bi-check-circle-fill me-1"></i>${escapeHtml(m.name)}${cancelTag} จ่ายแล้ว
                        </span>
                    `;
                }

                if (st.paidPending > 0 && remainUnclaimed === 0) {
                    pendingCount++;
                    if (canManageBillPay) {
                        return `
                            <button type="button"
                                class="btn btn-sm btn-warning text-dark shadow-sm rounded-pill px-2 py-0 d-inline-flex align-items-center"
                                style="font-size: 0.7rem; height: 24px;"
                                onclick="openSlipReviewModal('pending', ${exp.billId})">
                                <i class="bi bi-hourglass-split me-1"></i>${escapeHtml(m.name)}${cancelTag} รอตรวจ ฿${st.paidPending.toLocaleString()}
                            </button>
                        `;
                    }
                    return `
                        <span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle rounded-pill px-2 py-1 fw-normal" style="font-size: 0.7rem;">
                            <i class="bi bi-hourglass-split me-1"></i>${escapeHtml(m.name)}${cancelTag} รอตรวจ
                        </span>
                    `;
                }

                unpaidCount++;
                unpaidTotal += remainForBill;
                if (canManageBillPay) {
                    const iconHtml = isBusy
                        ? `<span class="spinner-border spinner-border-sm me-1" style="width:0.65rem;height:0.65rem;"></span>`
                        : `<i class="bi bi-square me-1"></i>`;
                    const extraPending = st.paidPending > 0 ? ` (รอตรวจ ฿${st.paidPending.toLocaleString()})` : '';
                    return `
                        <button type="button"
                            class="btn btn-sm btn-outline-secondary bg-white rounded-pill px-2 py-0 d-inline-flex align-items-center"
                            style="font-size: 0.7rem; height: 24px;"
                            title="คลิกเพื่อติ๊กว่าจ่ายเงินบิลนี้แล้ว"
                            data-bill-id="${exp.billId}"
                            data-member="${escapeHtml(m.name)}"
                            data-next-paid="true"
                            ${isBusy ? 'disabled' : ''}
                            onclick="handleToggleMainMemberPaid(this)">
                            ${iconHtml}${escapeHtml(m.name)}${cancelTag} ฿${remainUnclaimed.toLocaleString()}${extraPending}
                        </button>
                    `;
                }
                return `
                    <span class="badge bg-white text-secondary border rounded-pill px-2 py-1 fw-normal" style="font-size: 0.7rem;">
                        <i class="bi bi-clock me-1"></i>${escapeHtml(m.name)}${cancelTag} ค้าง ฿${remainForBill.toLocaleString()}
                    </span>
                `;
            }).join('');

            const isOpen = __openMainChecklists.has(String(exp.billId));
            const summaryLabel = unpaidCount === 0 && pendingCount === 0
                ? `<span class="text-success fw-bold">ครบ ${paidCount}/${payingCount} คน</span>`
                : `จ่าย ${paidCount}/${payingCount}${pendingCount > 0 ? ` • รอตรวจ ${pendingCount}` : ''}${unpaidTotal > 0 ? ` • ค้าง ฿${unpaidTotal.toLocaleString()}` : ''}`;

            const slipQuickBtn = (canManageBillPay && pendingCount > 0) ? `
                <button type="button" class="btn btn-sm btn-warning text-dark rounded-pill py-0 px-2" style="font-size:0.66rem;" onclick="openSlipReviewModal('pending', ${exp.billId})">
                    <i class="bi bi-patch-check me-1"></i>ตรวจสลิปบิลนี้
                </button>
            ` : '';

            checklistSectionHTML = `
                <div class="mt-2 d-flex flex-wrap align-items-center gap-2">
                    <button type="button" class="btn btn-sm btn-light border rounded-pill py-0 px-2" style="font-size: 0.68rem;" onclick="toggleMainBillChecklist(${exp.billId})">
                        <i class="bi bi-chevron-${isOpen ? 'up' : 'down'} me-1"></i>เช็คคนจ่าย: ${summaryLabel}
                    </button>
                    ${slipQuickBtn}
                </div>
                <div class="${isOpen ? '' : 'd-none'} mt-2 p-2 rounded-2 bg-light border">
                    <div class="d-flex flex-wrap gap-1 align-items-center">${pillsHTML}</div>
                    <div class="text-muted mt-1" style="font-size: 0.66rem;">
                        ${canManageBillPay
                            ? '*กดปุ่มชื่อเพื่อติ๊กจ่ายสด/โอนนอกแอปได้ทันที (รายการที่จ่ายผ่านสลิปให้เปลี่ยนสถานะในคิวตรวจสลิป)'
                            : '*แสดงสถานะการชำระของสมาชิกในบิลนี้'}
                    </div>
                </div>
            `;
        }

        // กล่องประวัติคืนเงินประกัน (เฉพาะบิล bi-shield-check)
        let depositBoxHTML = '';
        if (exp.icon === 'bi-shield-check') {
            if (isEstimateBill) {
                depositBoxHTML = `<div class="text-muted mt-1" style="font-size:0.66rem;"><i class="bi bi-shield me-1"></i>เปลี่ยนเป็น "จ่ายจริง" เพื่อบันทึกคืนเงินประกัน</div>`;
            } else {
                const hasRefundRecord = meta2b.depositRefunded > 0 || meta2b.depositNote !== '';
                const deductAmt = Math.max(0, Math.round(exp.totalAmount) - meta2b.depositRefunded);
                const summaryLine = hasRefundRecord
                    ? `<div class="text-success fw-bold" style="font-size:0.68rem;">คืนเข้ากองกลาง ฿${meta2b.depositRefunded.toLocaleString()} • หัก/ไม่คืน ฿${deductAmt.toLocaleString()}${meta2b.depositNote ? ` (${escapeHtml(meta2b.depositNote)})` : ''}</div>`
                    : '';
                const depBtn = canEditBill
                    ? `<button type="button" class="btn btn-sm btn-outline-success rounded-pill py-0 px-2 mt-1" style="font-size:0.66rem;" onclick="openDepositRefundModal(${exp.billId})"><i class="bi bi-shield-check me-1"></i>${hasRefundRecord ? 'แก้ไขยอดคืนประกัน' : 'บันทึกคืนเงินประกัน'}</button>`
                    : '';
                depositBoxHTML = (summaryLine || depBtn) ? `<div class="mt-1">${summaryLine}${depBtn}</div>` : '';
            }
        }

        const editBtn = canEditBill ? `<i class="bi bi-pencil-square text-primary ms-1 p-1" style="cursor:pointer;" title="แก้ไขบิล" onclick="openMainBillModal(${exp.billId})"></i>` : '';
        const delBtn = isAdmin ? `<i class="bi bi-trash text-danger p-1" style="cursor:pointer;" title="ลบบิล" onclick="deleteMainBill(${exp.billId})"></i>` : '';

        const receiptBtnHTML = (metaRaw && getSafeHttpUrl(metaRaw.receiptUrl)) ? `
            <div class="mt-1">
                <button type="button" class="btn btn-sm btn-outline-secondary rounded-pill py-0 px-2" style="font-size:0.66rem;"
                    data-receipt-url="${escapeHtml(metaRaw.receiptUrl)}"
                    data-bill-name="${escapeHtml(exp.billName)}"
                    onclick="openReceiptPreview(this.dataset.receiptUrl, 'ใบเสร็จ: ' + this.dataset.billName)">
                    <i class="bi bi-file-earmark-image me-1"></i>ดูใบเสร็จ
                </button>
            </div>
        ` : '';

        const displayStatusText = isEstimateBill
            ? `<small class="text-warning-emphasis fw-bold">ยังไม่รวมยอดเก็บเงินจนกว่าจะจ่ายจริง</small>`
            : statusText;
        const displayAmountText = isEstimateBill
            ? `<span class="text-muted">~฿${exp.totalAmount.toLocaleString()}</span>`
            : amountText;
        const displayChecklistHTML = isEstimateBill ? '' : checklistSectionHTML;

        htmlMain += `
            <div class="mb-2 pb-2 border-bottom">
                <div class="d-flex justify-content-between align-items-start gap-2">
                    <div class="d-flex align-items-start gap-2 ${isEstimateBill ? 'text-muted' : colorClass} flex-grow-1">
                        <i class="bi ${exp.icon} fs-5 text-muted mt-1"></i>
                        <div class="flex-grow-1">
                            <p class="mb-0 small fw-bold">${escapeHtml(exp.billName)} ${stageBadgeHTML}${splitBadgeHTML} ${editBtn}${delBtn}</p>
                            ${displayStatusText} <small class="text-muted">(รวม ฿${exp.totalAmount.toLocaleString()})</small>
                            ${payerMetaHTML}
                            ${depositBoxHTML}
                            ${receiptBtnHTML}
                        </div>
                    </div>
                    <div class="${isEstimateBill ? 'text-muted' : colorClass} fw-bold flex-shrink-0">${displayAmountText}</div>
                </div>
                ${displayChecklistHTML}
            </div>
        `;
    });
    expenseListMain.innerHTML = htmlMain || '<div class="text-center text-muted small py-3">ยังไม่มีบิลกองกลางหลัก</div>';

    const btnAddMain = document.getElementById('btn-add-main-bill');
    if (btnAddMain) {
        if (isFinanceManager) btnAddMain.classList.remove('d-none');
        else btnAddMain.classList.add('d-none');
    }

    // 2.2 วาดบิลกลุ่มย่อย (เหมือนเดิมทุกประการ)
    const visibleGroups = subCalc.allGroups.filter(g => !g.excluded.includes(userName) || g.creator === userName || isAdmin);
    let htmlTravel = "";

    if (visibleGroups.length === 0) {
        expenseListTravel.innerHTML = '<div class="text-center text-muted small py-3">ยังไม่มีบิลกลุ่มย่อย กดปุ่มสร้างกลุ่มด้านบนได้เลย</div>';
    } else {
        visibleGroups.forEach((group, idx) => {
            const gStat = subCalc.groupStats[group.id] || { totalAmount: 0, perPersonTotal: 0, bills: [] };
            const peopleInGroupCount = membersData.filter(m => m.isActive && !group.excluded.includes(m.name)).length;
            const isMeInGroup = myUserObj.isActive && !group.excluded.includes(userName);
            const canManageGroup = isAdmin || (group.creator !== '' && group.creator === userName);

            let expenseItemsHTML = '';

            gStat.bills.forEach(item => {
                const meta = subCalc.billsMeta[item.id];
                const canManageBill = isAdmin || (item.effectiveCreator !== '' && item.effectiveCreator === userName);
                const canTogglePay = isAdmin || (item.effectiveCreator !== '' && item.effectiveCreator === userName) || (item.payer !== '' && item.payer === userName);

                const billActions = canManageBill ? `
                    <i class="bi bi-pencil-square text-primary p-1" style="cursor:pointer;" title="แก้ไขบิล" onclick="openSubBillModal(${group.id}, ${item.id})"></i>
                    <i class="bi bi-trash text-danger p-1" style="cursor:pointer;" title="ลบบิล" onclick="deleteSubBill(${item.id})"></i>
                ` : '';

                const metaLine = item.payer
                    ? `จ่ายโดย: ${escapeHtml(item.payer)}${item.creator && item.creator !== item.payer ? ` • สร้างโดย: ${escapeHtml(item.creator)}` : ''}`
                    : (item.creator ? `สร้างโดย: ${escapeHtml(item.creator)}` : '');

                let checklistHTML = '';
                if (meta && meta.crewMembers.length > 0) {
                    const pills = meta.crewMembers.map(m => {
                        if (item.payer && m.name === item.payer) {
                            return `
                                <span class="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill px-2 py-1" style="font-size: 0.72rem;">
                                    <i class="bi bi-wallet2 me-1"></i>${escapeHtml(m.name)} (จ่ายให้)
                                </span>
                            `;
                        }

                        const paid = isSubBillMemberPaid(item.id, m.name);
                        const inFlightKey = `${item.id}::${m.name}`;
                        const isBusy = __subPayInFlight.has(inFlightKey);

                        if (canTogglePay) {
                            const btnStyle = paid ? 'btn-success text-white shadow-sm' : 'btn-outline-secondary bg-white';
                            const iconHtml = isBusy
                                ? `<span class="spinner-border spinner-border-sm me-1" style="width:0.65rem;height:0.65rem;"></span>`
                                : `<i class="bi ${paid ? 'bi-check-square-fill' : 'bi-square'} me-1"></i>`;
                            return `
                                <button type="button"
                                    class="btn btn-sm ${btnStyle} rounded-pill px-2 py-0 d-inline-flex align-items-center"
                                    style="font-size: 0.72rem; height: 24px;"
                                    data-bill-id="${item.id}"
                                    data-member="${escapeHtml(m.name)}"
                                    data-next-paid="${!paid}"
                                    ${isBusy ? 'disabled' : ''}
                                    onclick="handleToggleSubPay(this)">
                                    ${iconHtml}${escapeHtml(m.name)} ฿${meta.perPerson.toLocaleString()}
                                </button>
                            `;
                        } else {
                            const badgeStyle = paid
                                ? 'bg-success-subtle text-success border border-success-subtle'
                                : 'bg-white text-secondary border';
                            return `
                                <span class="badge ${badgeStyle} rounded-pill px-2 py-1 fw-normal" style="font-size: 0.72rem;">
                                    <i class="bi ${paid ? 'bi-check-circle-fill' : 'bi-clock'} me-1"></i>${escapeHtml(m.name)} ${paid ? 'จ่ายแล้ว' : `ค้าง ฿${meta.perPerson.toLocaleString()}`}
                                </span>
                            `;
                        }
                    }).join('');

                    const nonPayerTotal = meta.paidCount + meta.unpaidCount;
                    let progressNote = '';
                    if (nonPayerTotal === 0) {
                        progressNote = `<span class="text-success"><i class="bi bi-check-all"></i> ไม่มีคนค้างจ่าย</span>`;
                    } else if (meta.unpaidCount === 0) {
                        progressNote = `<span class="text-success fw-bold"><i class="bi bi-check-circle-fill"></i> เคลียร์ครบแล้ว (${meta.paidCount}/${nonPayerTotal} คน)</span>`;
                    } else {
                        progressNote = `<span class="text-muted">จ่ายแล้ว ${meta.paidCount}/${nonPayerTotal} คน</span> • <span class="text-danger fw-bold">เหลือรอรับ ฿${meta.unpaidAmount.toLocaleString()}</span>`;
                    }

                    checklistHTML = `
                        <div class="mt-2 pt-1">
                            <div class="d-flex flex-wrap gap-1 align-items-center">${pills}</div>
                            <div class="d-flex justify-content-between align-items-center mt-1" style="font-size: 0.68rem;">
                                <span class="text-muted">หารตกคนละ ฿${meta.perPerson.toLocaleString()}</span>
                                <span>${progressNote}</span>
                            </div>
                        </div>
                    `;
                }

                expenseItemsHTML += `
                    <div class="mt-2 pb-2 border-bottom border-light">
                        <div class="d-flex justify-content-between align-items-center gap-2 small">
                            <div class="flex-grow-1">
                                <i class="bi ${escapeHtml(item.icon)} text-muted me-1"></i>
                                <span class="fw-bold">${escapeHtml(item.itemTitle)}</span>
                                ${metaLine ? `<br><span class="text-muted" style="font-size: 0.7rem;">${metaLine}</span>` : ''}
                            </div>
                            <div class="d-flex align-items-center gap-1 flex-shrink-0">
                                <span class="fw-bold text-dark me-1">฿${item.totalAmount.toLocaleString()}</span>
                                ${billActions}
                            </div>
                        </div>
                        ${checklistHTML}
                    </div>
                `;
            });

            const groupActionsHTML = canManageGroup ? `
                <button type="button" class="btn btn-sm btn-primary rounded-pill px-2 py-0 shadow-sm" title="เพิ่มบิลเข้ากลุ่ม" onclick="event.stopPropagation(); openSubBillModal(${group.id})">
                    <i class="bi bi-plus-lg"></i>
                </button>
                <button type="button" class="btn btn-sm btn-outline-primary rounded-circle p-0" style="width:26px;height:26px;" title="แก้ไขกลุ่ม" onclick="event.stopPropagation(); openSubGroupModal(${group.id})">
                    <i class="bi bi-pencil-fill" style="font-size:0.7rem;"></i>
                </button>
                <button type="button" class="btn btn-sm btn-outline-danger rounded-circle p-0" style="width:26px;height:26px;" title="ลบกลุ่ม" onclick="event.stopPropagation(); deleteSubGroup(${group.id})">
                    <i class="bi bi-trash-fill" style="font-size:0.7rem;"></i>
                </button>
            ` : '';

            const collapseId = `subGroupCollapse_${group.id}_${idx}`;
            const splitBadgeHTML = isMeInGroup
                ? `<span class="badge bg-danger rounded-pill px-3 py-1 mt-1 fs-6 shadow-sm">รวมส่วนแบ่งคนละ ฿${gStat.perPersonTotal.toLocaleString()}</span>`
                : `<span class="badge bg-secondary rounded-pill px-3 py-1 mt-1 shadow-sm">ไม่ได้ร่วมหาร (คนละ ฿${gStat.perPersonTotal.toLocaleString()})</span>`;

            htmlTravel += `
                <div class="glass-card mb-3 shadow-sm overflow-hidden" style="background-color: #f8f9fa;">
                    <div class="p-3 d-flex justify-content-between align-items-center gap-2" data-bs-toggle="collapse" data-bs-target="#${collapseId}" style="cursor: pointer;">
                        <div class="flex-grow-1">
                            <h6 class="fw-bold text-primary mb-0">
                                <i class="bi bi-collection me-1"></i>${escapeHtml(group.cleanName)}
                                <span class="badge bg-light text-dark border ms-1">${peopleInGroupCount} คน</span>
                            </h6>
                            ${group.creator ? `<small class="text-muted" style="font-size:0.68rem;">สร้างโดย: ${escapeHtml(group.creator)}</small>` : ''}
                        </div>
                        <div class="d-flex align-items-center gap-1 flex-shrink-0">
                            ${groupActionsHTML}
                            <i class="bi bi-chevron-down text-muted small ms-1"></i>
                        </div>
                    </div>

                    <div id="${collapseId}" class="collapse show px-3 pb-3 border-top pt-2">
                        ${expenseItemsHTML || '<div class="small text-muted text-center py-2">ยังไม่มีรายการบิลในกลุ่มนี้</div>'}

                        <div class="mt-2 pt-2 text-end">
                            <div class="small text-muted">รวมทั้งกลุ่ม ฿${gStat.totalAmount.toLocaleString()}</div>
                            ${splitBadgeHTML}
                            <div class="small text-muted mt-1" style="font-size:0.68rem;">*ผู้สร้างบิล คนสำรองจ่าย และแอดมิน สามารถกดติ๊กรับเงินได้</div>
                        </div>
                    </div>
                </div>
            `;
        });
        expenseListTravel.innerHTML = htmlTravel;
    }

    // --- สรุปยอดด้านล่างสุดของการ์ดบิล ---
    document.getElementById('fund-total-owed-display').textContent = totalAll.toLocaleString();
    const totalSubtextEl = document.getElementById('fund-total-owed-subtext');
    if (totalSubtextEl) {
        totalSubtextEl.textContent = `กองกลาง ฿${myFin.totalOwed.toLocaleString()} + กลุ่มย่อย ฿${mySub.totalShare.toLocaleString()}`;
    }

    const grandTotalBurn = mainTripTotal + subCalc.subTripTotal;
    const grandTotalEl = document.getElementById('fund-grand-total');
    if (grandTotalEl) grandTotalEl.textContent = grandTotalBurn.toLocaleString();
    const grandSubtextEl = document.getElementById('fund-grand-total-subtext');
    if (grandSubtextEl) {
        grandSubtextEl.textContent = `กองกลาง ฿${mainTripTotal.toLocaleString()} + กลุ่มย่อย ฿${subCalc.subTripTotal.toLocaleString()}`;
    }

    // --- 3. จัดการสิทธิ์แอดมิน ---
    const adminControls = document.getElementById('admin-controls');
    if (adminControls) {
        if (isAdmin) adminControls.classList.remove('d-none');
        else adminControls.classList.add('d-none');
    }

    // --- 4. แสดงสถานะเพื่อนๆ ทุกคนในทริป (กองกลาง + หักกลบ + รอตรวจ + บิลย่อย) ---
    const listContainer = document.getElementById('fund-members-list');
    const titleEl = document.getElementById('fund-members-title');
    if (titleEl) {
        let activeCount = membersData.filter(m => m.isActive).length;
        titleEl.innerHTML = `📋 สถานะสมาชิก (${activeCount} คน)`;
    }

    membersWithFin.sort((a, b) => {
        if (a.info.isActive !== b.info.isActive) return a.info.isActive ? -1 : 1;
        return (b.fin.totalPaid + b.fin.offsetCredit) - (a.fin.totalPaid + a.fin.offsetCredit);
    });

    let htmlMembers = "";
    membersWithFin.forEach(item => {
        let member = item.info;
        let memFin = item.fin;
        let memSub = item.sub;
        let memRemain = memFin.netRemain;
        let memSettled = memFin.totalPaid + memFin.offsetCredit;

        let statusBadge = "";
        let subBadge = "";
        let opacity = "1";

        if (!member.isActive) {
            statusBadge = `<span class="badge bg-secondary-subtle text-secondary border border-secondary-subtle rounded-pill text-nowrap flex-shrink-0" style="font-size: 0.72rem;">ยกเลิกทริป</span>`;
            opacity = "0.5";
        } else {
            if (memRemain < 0) {
                statusBadge = `<span class="badge bg-info-subtle text-info-emphasis border border-info-subtle rounded-pill text-nowrap flex-shrink-0" style="font-size: 0.72rem;">ได้คืน ฿${Math.abs(memRemain).toLocaleString()}</span>`;
            } else if (memRemain === 0 && memFin.totalOwed > 0) {
                statusBadge = `<span class="badge bg-success-subtle text-success border border-success-subtle rounded-pill text-nowrap flex-shrink-0" style="font-size: 0.72rem;">กองกลางครบ</span>`;
            } else {
                statusBadge = `<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle rounded-pill text-nowrap flex-shrink-0" style="font-size: 0.72rem;">กองกลางค้าง ฿${memRemain.toLocaleString()}</span>`;
            }

            if (memFin.pendingPaid > 0) {
                subBadge += `<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle rounded-pill text-nowrap" style="font-size: 0.68rem;">รอตรวจ ฿${memFin.pendingPaid.toLocaleString()}</span>`;
            }
            if (memFin.reimbursePending > 0) {
                subBadge += `<span class="badge bg-info-subtle text-info-emphasis border border-info-subtle rounded-pill text-nowrap" style="font-size: 0.68rem;">รอเบิกคืน ฿${memFin.reimbursePending.toLocaleString()}</span>`;
            }
            if (memSub.remainTotal > 0) {
                subBadge += `<span class="badge bg-danger-subtle text-danger border border-danger-subtle rounded-pill text-nowrap" style="font-size: 0.68rem;">บิลย่อยค้าง ฿${memSub.remainTotal.toLocaleString()}</span>`;
            } else if (memSub.totalShare > 0) {
                subBadge += `<span class="badge bg-success-subtle text-success border border-success-subtle rounded-pill text-nowrap" style="font-size: 0.68rem;">บิลย่อยครบ</span>`;
            }
            if (memSub.receivableTotal > 0) {
                subBadge += `<span class="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill text-nowrap" style="font-size: 0.68rem;">รอรับคืน ฿${memSub.receivableTotal.toLocaleString()}</span>`;
            }
        }

        let borderStyle = member.name === userName ? "border-left: 4px solid var(--color-4);" : "";
        let offsetHint = memFin.offsetCredit > 0 ? ` <span class="text-success text-nowrap">(หักกลบ ฿${memFin.offsetCredit.toLocaleString()})</span>` : '';

        htmlMembers += `
            <div class="glass-card p-3 mb-2 shadow-sm" style="opacity: ${opacity}; ${borderStyle}">
                <div class="d-flex align-items-center gap-3">
                    <div class="bg-light border rounded-circle d-flex align-items-center justify-content-center fw-bold text-secondary flex-shrink-0" style="width: 45px; height: 45px; overflow: hidden;">
                        ${member.img ? `<img src="${escapeHtml(member.img)}" style="width: 100%; height: 100%; object-fit: cover;">` : escapeHtml(member.name.substring(0, 1))}
                    </div>
                    <div class="flex-grow-1" style="min-width: 0;">
                        <div class="d-flex justify-content-between align-items-center gap-2">
                            <h6 class="mb-0 fw-bold text-truncate ${member.name === userName ? 'text-danger' : ''} ${!member.isActive ? 'text-decoration-line-through' : ''}" style="min-width: 0;">${escapeHtml(member.name)}</h6>
                            ${statusBadge}
                        </div>
                        <small class="d-block text-muted mt-1" style="line-height: 1.35;">
                            กองกลาง: <span class="text-nowrap">฿${memSettled.toLocaleString()} / ฿${memFin.totalOwed.toLocaleString()}</span>${offsetHint}
                        </small>
                    </div>
                </div>
                ${subBadge ? `
                    <div class="d-flex flex-wrap gap-1 mt-2 pt-2 border-top">
                        ${subBadge}
                    </div>
                ` : ''}
            </div>
        `;
    });

    listContainer.innerHTML = htmlMembers;

    const overlay = document.getElementById('fund-loading-overlay');
    if (overlay) overlay.classList.add('d-none');
}

// =========================================================
// 🛒 ระบบแนบสลิป & ตะกร้าหักหนี้อัจฉริยะ (Smart Slip)
// =========================================================
window.notifyPayment = function() {
    const { userName, myUserObj } = getCurrentAuthContext();
    const s = tripFinanceSettings || {};
    const myFin = getUserFinancials(userName);

    // คำนวณยอดค้างกองกลางที่ยังไม่ได้จ่ายและยังไม่มีสลิปรอตรวจ (หักเครดิต offset แล้ว)
    const defaultAmt = myUserObj.isActive
        ? calculateDebts([userName]).reduce((sum, d) => sum + d.remaining, 0)
        : 0;

    const pendingHintHTML = (defaultAmt === 0 && myFin.pendingPaid > 0)
        ? `<div class="alert alert-warning small py-2 mb-2 text-start"><i class="bi bi-hourglass-split me-1"></i>คุณมีสลิปกองกลางรอตรวจสอบ ฿${myFin.pendingPaid.toLocaleString()} อยู่แล้ว (หากโอนแทนเพื่อนสามารถปรับยอด QR หรือแนบสลิปได้ตามปกติ)</div>`
        : '';

    // กรณีไม่ได้อัปโหลดรูป QR แต่ใส่เบอร์/เลขพร้อมเพย์ไว้ ให้ปรับยอดโอนใน QR ได้ (เผื่อโอนแทนเพื่อน)
    const canEditQrAmt = !getSafeHttpUrl(s.qrImageUrl) && Boolean(s.promptPayId);
    const qrAmtControlHTML = canEditQrAmt ? `
        <div class="input-group input-group-sm mb-3">
            <span class="input-group-text">ยอดใน QR (บาท)</span>
            <input type="number" id="notify-qr-amount" class="form-control text-end fw-bold" value="${defaultAmt || ''}" placeholder="0 (ไม่ระบุยอด)">
            <button class="btn btn-outline-primary" type="button" id="btn-update-notify-qr">อัปเดต</button>
        </div>
    ` : '';

    Swal.fire({
        title: 'โอนเงินกองกลาง & แนบสลิป',
        html: `
            ${pendingHintHTML}
            ${buildTreasurerPayCardHTML(defaultAmt, 'notify-pay-qr')}
            ${qrAmtControlHTML}
            <label for="notify-slip-file" class="btn btn-danger fw-bold rounded-pill w-100 py-2 shadow-sm mb-1" style="cursor: pointer;">
                <i class="bi bi-cloud-arrow-up-fill me-1"></i> แนบสลิปที่โอนแล้ว
            </label>
            <input type="file" id="notify-slip-file" accept="image/*" class="d-none">
            <div class="text-muted mt-1" style="font-size: 0.72rem;">รองรับไฟล์รูปภาพไม่เกิน 5MB</div>
        `,
        showConfirmButton: false,
        showCancelButton: true,
        cancelButtonText: 'ปิด',
        didOpen: () => {
            renderTreasurerPromptPayQR('notify-pay-qr', defaultAmt);

            const updateBtn = document.getElementById('btn-update-notify-qr');
            const amtInput = document.getElementById('notify-qr-amount');
            if (updateBtn && amtInput) {
                updateBtn.addEventListener('click', () => {
                    const customAmt = parseFloat(amtInput.value) || 0;
                    renderTreasurerPromptPayQR('notify-pay-qr', customAmt);
                });
            }

            const fileInput = document.getElementById('notify-slip-file');
            if (fileInput) {
                fileInput.addEventListener('change', function(e) {
                    const file = e.target.files[0];
                    if (!file) return;
                    if (file.size > 5 * 1024 * 1024) {
                        return Swal.fire('ไฟล์ใหญ่เกินไป!', 'ขอรูปสลิปไม่เกิน 5MB นะวัยรุ่น', 'error');
                    }
                    const amtEl = document.getElementById('notify-qr-amount');
                    const prefillAmount = amtEl ? (parseFloat(amtEl.value) || 0) : defaultAmt;

                    const reader = new FileReader();
                    reader.onload = function(event) {
                        openSmartAllocationUI(event.target.result, file, prefillAmount);
                    };
                    reader.readAsDataURL(file);
                });
            }
        }
    });
};

function openSmartAllocationUI(base64, file, prefillAmount = 0) {
    const currentUser = JSON.parse(localStorage.getItem('currentUser')) || {};
    const myName = currentUser.name || '';
    window.__smartAllocations = []; 
    
    let payersHTML = membersData.filter(m => m.isActive).map(m => `
        <label class="btn btn-sm ${m.name === myName ? 'btn-danger shadow-sm' : 'btn-outline-danger'} me-2 mb-2 rounded-pill px-3" style="cursor: pointer;">
            <input type="checkbox" class="d-none payer-checkbox" value="${m.name}" ${m.name === myName ? 'checked' : ''}> 
            <i class="bi bi-person-circle"></i> ${m.name}
        </label>
    `).join('');

    Swal.fire({
        title: 'กรอกข้อมูล',
        html: `
            <img src="${base64}" class="img-fluid rounded-3 mb-3 shadow-sm border" style="max-height: 180px; object-fit: contain;">
            
            <div class="mb-3 text-start">
                <label class="fw-bold mb-1 text-secondary">ยอดเงินในสลิป (บาท)</label>
                <input type="number" id="slip-total" class="form-control form-control-lg text-center fw-bold text-success" placeholder="กรอกยอดที่โอน" value="${prefillAmount > 0 ? prefillAmount : ''}" style="font-size: 1.5rem;">
            </div>
            
            <div class="mb-3 text-start bg-light p-2 rounded-3 border">
                <label class="small fw-bold mb-1"><i class="bi bi-people-fill"></i> จ่ายให้ใครบ้าง? (ติ๊กเลือกได้)</label>
                <div id="payer-list" class="d-flex flex-wrap">${payersHTML}</div>
            </div>
            
            <div class="mb-2 text-start">
                <div class="d-flex justify-content-between align-items-end border-bottom pb-2">
                    <label class="small fw-bold mb-0">รายการที่ค้างจ่าย</label>
                    <span class="small fw-bold text-dark badge bg-warning">ยอดในมือ: ฿<span id="display-balance">0</span></span>
                </div>
                <div id="debt-list" class="mt-2" style="max-height: 250px; overflow-y: auto;"></div>
            </div>
        `,
        showCancelButton: true,
        confirmButtonColor: 'var(--color-4)',
        confirmButtonText: '🚀 บันทึกสลิป',
        cancelButtonText: 'ยกเลิก',
        didOpen: setupSmartSlipLogic, 
        preConfirm: () => {
            const inputAmount = parseFloat(document.getElementById('slip-total').value);
            if(!inputAmount || inputAmount <= 0) {
                Swal.showValidationMessage('อย่าลืมกรอกยอดเงินในสลิปด้วยจ้า!'); return false;
            }
            
            const finalAllocations = window.__smartAllocations.filter(d => d.allocated > 0).map(d => ({
                paidFor: d.paidFor,
                billId: d.billId,
                amount: d.allocated
            }));

            if(finalAllocations.length === 0) {
                Swal.showValidationMessage('เงินเหลือ! กรุณาติ๊กเลือกรายการที่จะจ่ายด้านล่างด้วย'); return false;
            }
            
            let totalAllocated = finalAllocations.reduce((sum, d) => sum + d.amount, 0);
            if(totalAllocated !== inputAmount) {
                Swal.showValidationMessage('จัดสรรเงินยังไม่ครบดี หรือเกินยอดสลิปนะ เช็คใหม่ๆ'); return false;
            }

            return { transferBy: myName, allocations: finalAllocations, base64: base64, fileName: file.name, mimeType: file.type };
        }
    }).then((result) => {
        if (result.isConfirmed) uploadSmartSlipToServer(result.value);
    });
}

function setupSmartSlipLogic() {
    let currentDebts = [];
    const inputTotal = document.getElementById('slip-total');
    const displayBalance = document.getElementById('display-balance');
    const debtList = document.getElementById('debt-list');
    const payerCheckboxes = document.querySelectorAll('.payer-checkbox');

    // อ่านยอดตั้งต้นที่รับมาจากหน้า QR (ถ้ามี)
    let totalSlipAmount = Math.max(0, parseFloat(inputTotal.value) || 0);
    let remainingBalance = totalSlipAmount;

    function renderDebtsUI() {
        const selectedPayers = Array.from(payerCheckboxes).filter(c => c.checked).map(c => c.value);
        const newDebts = calculateDebts(selectedPayers);

        newDebts.forEach(nd => {
            const existing = currentDebts.find(cd => cd.billId === nd.billId && cd.paidFor === nd.paidFor);
            if (existing) nd.allocated = Math.min(existing.allocated, nd.remaining);
        });
        currentDebts = newDebts;
        window.__smartAllocations = currentDebts;
        updateAllocationsUI();
    }

    function updateAllocationsUI() {
        let totalAllocated = currentDebts.reduce((sum, d) => sum + d.allocated, 0);
        remainingBalance = totalSlipAmount - totalAllocated;
        displayBalance.innerText = remainingBalance.toLocaleString();

        debtList.innerHTML = '';
        if (currentDebts.length === 0) {
            debtList.innerHTML = '<div class="text-center text-muted small py-3">ไม่มีรายการค้างจ่าย (หรือมีสลิปรอแอดมินตรวจ) 🎉</div>';
            return;
        }

        // 1. จัดกลุ่มบิลตามชื่อคน (Group by paidFor) โดยเก็บ index ตัวจริงไว้
        let groupedDebts = {};
        currentDebts.forEach((debt, index) => {
            if (!groupedDebts[debt.paidFor]) {
                groupedDebts[debt.paidFor] = [];
            }
            groupedDebts[debt.paidFor].push({ debt, index });
        });

        // 2. วนลูปวาดรายการตามแต่ละคน
        for (const [person, debts] of Object.entries(groupedDebts)) {
            const header = document.createElement('div');
            header.className = 'mt-3 mb-2 px-1 text-start d-flex align-items-center gap-2 border-bottom pb-1';
            header.innerHTML = `
                <div class="bg-danger text-white rounded-circle d-flex align-items-center justify-content-center shadow-sm" style="width: 28px; height: 28px;">
                    <i class="bi bi-person-fill small"></i>
                </div>
                <h6 class="fw-bold text-dark mb-0">บิลของ ${escapeHtml(person)}</h6>
            `;
            debtList.appendChild(header);

            debts.forEach(item => {
                const debt = item.debt;
                const index = item.index;
                const isChecked = debt.allocated > 0;
                const isPartial = isChecked && debt.allocated < debt.remaining;

                let badgeHtml = isChecked
                    ? `<span class="badge ${isPartial ? 'bg-warning text-dark' : 'bg-success'} rounded-pill shadow-sm">หัก ฿${debt.allocated.toLocaleString()}</span>`
                    : `<span class="badge bg-white text-secondary border rounded-pill">ค้าง ฿${debt.remaining.toLocaleString()}</span>`;

                const card = document.createElement('label');
                card.className = 'w-100 p-2 mb-2 border rounded-3 d-flex justify-content-between align-items-center shadow-sm transition-all ' +
                    (isChecked ? (isPartial ? 'bg-warning-subtle border-warning' : 'bg-success-subtle border-success') : 'bg-white');
                card.style.cursor = 'pointer';

                card.innerHTML = `
                    <div class="d-flex align-items-center gap-3">
                        <input class="form-check-input debt-check fs-4 m-0 shadow-sm" type="checkbox" data-index="${index}" ${isChecked ? 'checked' : ''} ${!isChecked && remainingBalance <= 0 ? 'disabled' : ''}>
                        <div style="line-height: 1.3;" class="text-start">
                            <span class="fw-bold text-dark d-block" style="font-size: 0.95rem;">${escapeHtml(debt.billName)}</span>
                        </div>
                    </div>
                    <div>${badgeHtml}</div>
                `;
                debtList.appendChild(card);
            });
        }

        // 3. ดักจับการกดติ๊กแต่ละรายการ
        document.querySelectorAll('.debt-check').forEach(chk => {
            chk.addEventListener('change', function() {
                const idx = parseInt(this.getAttribute('data-index'), 10);
                if (this.checked) {
                    if (remainingBalance > 0) {
                        let amountToTake = Math.min(remainingBalance, currentDebts[idx].remaining);
                        currentDebts[idx].allocated = amountToTake;
                    } else {
                        this.checked = false;
                    }
                } else {
                    currentDebts[idx].allocated = 0;
                }
                updateAllocationsUI();
            });
        });
    }

    inputTotal.addEventListener('input', function() {
        totalSlipAmount = Math.max(0, parseFloat(this.value) || 0);
        currentDebts.forEach(d => d.allocated = 0);
        updateAllocationsUI();
    });

    payerCheckboxes.forEach(chk => {
        chk.addEventListener('change', function() {
            if (this.checked) this.parentElement.classList.replace('btn-outline-danger', 'btn-danger');
            else this.parentElement.classList.replace('btn-danger', 'btn-outline-danger');
            renderDebtsUI();
        });
    });

    renderDebtsUI();
}

function uploadSmartSlipToServer(data) {
    Swal.fire({ title: 'กำลังแยกรายการจ่าย...', html: 'รอแป๊บนึงนะวัยรุ่น 💸', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    
    const payload = {
        action: 'uploadSlipSmart',
        tripId: localStorage.getItem('currentTripId'),
        transferBy: data.transferBy,
        allocations: data.allocations,
        base64: data.base64,
        fileName: data.fileName,
        mimeType: data.mimeType
    };

    fetch(API_URL, { 
        method: 'POST', 
        body: JSON.stringify(payload),
        redirect: 'follow'
    })
    .then(res => res.text())
    .then(textData => {
        let res;
        try {
            res = JSON.parse(textData);
        } catch (e) {
            res = { status: 'success' };
        }

        // เช็คแบบยืดหยุ่น ถ้าไม่มีสถานะ error หรือสถานะเป็น success ให้ตีว่าสำเร็จหมด
        if (!res.status || res.status === 'success' || res.status === 'ok') {
            Swal.fire('ชำระเงินสำเร็จ!', 'ระบบอัปเดตยอดคงเหลือเรียบร้อย', 'success');
            syncAppData(false); 
        } else {
            Swal.fire('Error', res.message || 'เกิดข้อผิดพลาดบางอย่าง', 'error');
        }
    })
    .catch(err => {
        Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error');
        console.error(err);
    });
}

// =========================================================
// ⚙️ แอดมินโซน
// =========================================================
window.adminManageExpenses = function() {
    Swal.fire({ title: 'จัดการบิล', text: 'ไปเพิ่ม/ลดค่าใช้จ่ายในชีต Expenses ได้เลยครับ', icon: 'info' });
}
window.adminManageMembers = function() {
    Swal.fire({ title: 'จัดการสมาชิก', text: 'สลับ TRUE/FALSE ในชีต Members เพื่อเปิดปิดลูกทัวร์', icon: 'warning' });
}
window.adminUpdatePayment = function() {
    Swal.fire({ title: 'ดูประวัติสลิป', text: 'ข้อมูลโอนเงินจะไปกองอยู่ในชีต Transactions แบบแยกบรรทัดให้เรียบร้อย!', icon: 'success' });
}

// =========================================================
// 📂 ระบบจัดการบิลกลุ่มย่อย (สร้างซ้ำได้ / แก้ไข / ลบ)
// =========================================================
function renderSubBillIconRadio(iconClass, label, defaultIcon) {
    const isChecked = iconClass === defaultIcon;
    const btnClass = isChecked ? 'btn-primary text-white shadow-sm' : 'btn-outline-secondary';
    return `
        <label class="btn ${btnClass} p-2 rounded-3 sub-bill-type-btn" style="width: 78px;">
            <input type="radio" name="subBillType" value="${iconClass}" class="d-none" ${isChecked ? 'checked' : ''}>
            <i class="bi ${iconClass} fs-4 d-block"></i><small style="font-size: 0.68rem;">${label}</small>
        </label>
    `;
}

// 1) สร้าง / แก้ไข หัวกลุ่มย่อย
window.openSubGroupModal = function(groupId = null) {
    const { currentUser, userName, myUserObj, isAdmin } = getCurrentAuthContext();
    const isEdit = groupId !== null;
    let group = null;

    if (isEdit) {
        group = getSubGroups().find(g => g.id === Number(groupId));
        if (!group) return Swal.fire('แจ้งเตือน', 'ไม่พบข้อมูลกลุ่มนี้', 'error');
        const canManage = isAdmin || (group.creator !== '' && group.creator === userName);
        if (!canManage) return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะคนสร้างกลุ่มหรือแอดมินเท่านั้นที่แก้ไขได้', 'warning');
    } else if (!isAdmin && !myUserObj.isActive) {
        return Swal.fire('แจ้งเตือน', 'คุณไม่ได้อยู่ในรายชื่อผู้เดินทางทริปนี้', 'warning');
    }

    // แสดงสมาชิกที่ไปทริปทุกคน (เลือกซ้ำข้ามกลุ่มได้อิสระ) และคงคนที่เคยถูกเลือกไว้ตอนแก้ไข
    const memberCandidates = membersData.filter(m => m.isActive || (isEdit && !group.excluded.includes(m.name)));
    const membersHTML = memberCandidates.map(m => {
        const isChecked = isEdit ? !group.excluded.includes(m.name) : (m.name === userName);
        const btnClass = isChecked ? 'btn-primary shadow-sm' : 'btn-outline-primary';
        return `
            <label class="btn btn-sm ${btnClass} m-1 rounded-pill" style="cursor:pointer;">
                <input type="checkbox" class="d-none subgroup-member-checkbox" value="${escapeHtml(m.name)}" ${isChecked ? 'checked' : ''}>
                <i class="bi bi-person"></i> ${escapeHtml(m.name)}${!m.isActive ? ' (ยกเลิก)' : ''}
            </label>
        `;
    }).join('');

    Swal.fire({
        title: isEdit ? '✏️ แก้ไขกลุ่มย่อย' : 'สร้างกลุ่มย่อยใหม่',
        html: `
            <div class="text-start mb-3">
                <label class="small fw-bold text-muted mb-1">ชื่อกลุ่มย่อย (ห้ามซ้ำในทริปเดียวกัน)</label>
                <input type="text" id="subgroup-name" class="form-control" placeholder="เช่น ค่าเดินทางคันที่ 1, ก๊วนหมูกระทะ, ค่าเหล้า" value="${isEdit ? escapeHtml(group.cleanName) : ''}">
            </div>
            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">เลือกสมาชิกที่จะหารในกลุ่มนี้</label>
                <div class="d-flex flex-wrap">${membersHTML}</div>
            </div>
            <small class="text-muted">*เลือกสมาชิกซ้ำกับกลุ่มอื่นได้อิสระ สร้างและแก้ไขได้ไม่จำกัดกลุ่ม</small>
        `,
        showCancelButton: true,
        confirmButtonText: isEdit ? 'บันทึกการแก้ไข' : 'สร้างกลุ่ม',
        cancelButtonText: 'ยกเลิก',
        didOpen: () => {
            document.querySelectorAll('.subgroup-member-checkbox').forEach(chk => {
                chk.addEventListener('change', function() {
                    if (this.checked) this.parentElement.classList.replace('btn-outline-primary', 'btn-primary');
                    else this.parentElement.classList.replace('btn-primary', 'btn-outline-primary');
                });
            });
        },
        preConfirm: () => {
            const groupName = document.getElementById('subgroup-name').value.trim();
            const selected = Array.from(document.querySelectorAll('.subgroup-member-checkbox:checked')).map(c => c.value);

            if (!groupName) {
                Swal.showValidationMessage('กรุณาตั้งชื่อกลุ่มด้วยครับ!');
                return false;
            }
            if (/[\[\]|]/.test(groupName)) {
                Swal.showValidationMessage('ชื่อกลุ่มห้ามมีเครื่องหมาย [ ] หรือ | ครับ');
                return false;
            }
            const isDuplicate = getSubGroups().some(g =>
                g.cleanName.toLowerCase() === groupName.toLowerCase() && (!isEdit || g.id !== group.id)
            );
            if (isDuplicate) {
                Swal.showValidationMessage('มีชื่อกลุ่มนี้อยู่แล้วในทริปนี้ กรุณาใช้ชื่ออื่นครับ!');
                return false;
            }
            if (selected.length === 0) {
                Swal.showValidationMessage('กรุณาเลือกสมาชิกอย่างน้อย 1 คนครับ!');
                return false;
            }

            const excluded = membersData.filter(m => !selected.includes(m.name)).map(m => m.name);
            if (isEdit) {
                return {
                    action: 'updateSubGroup',
                    tripId: localStorage.getItem('currentTripId'),
                    groupId: group.id,
                    carName: groupName,
                    excluded: excluded,
                    requestUserId: currentUser.userId || ''
                };
            }
            return {
                action: 'createCarGroup',
                tripId: localStorage.getItem('currentTripId'),
                carName: groupName,
                excluded: excluded,
                creator: userName,
                requestUserId: currentUser.userId || ''
            };
        }
    }).then(result => {
        if (result.isConfirmed) {
            submitSubGroupAction(result.value, isEdit ? 'แก้ไขกลุ่มย่อยเรียบร้อย' : 'สร้างกลุ่มย่อยเรียบร้อย');
        }
    });
};

// คงชื่อฟังก์ชันเดิมไว้เผื่อปุ่มเก่าใน index.html ยังเรียก manageTravelBill()
window.manageTravelBill = window.openSubGroupModal;

// 2) ลบทั้งกลุ่มย่อย (รวมบิลย่อยข้างในทั้งหมด)
window.deleteSubGroup = function(groupId) {
    const { currentUser, userName, isAdmin } = getCurrentAuthContext();
    const group = getSubGroups().find(g => g.id === Number(groupId));
    if (!group) return Swal.fire('แจ้งเตือน', 'ไม่พบข้อมูลกลุ่มนี้', 'error');
    const canManage = isAdmin || (group.creator !== '' && group.creator === userName);
    if (!canManage) return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะคนสร้างกลุ่มหรือแอดมินเท่านั้นที่ลบได้', 'warning');

    const billCount = expensesData.filter(e =>
        e.icon !== SUB_GROUP_HEADER_ICON && String(e.name || '').indexOf(`[${group.cleanName}] `) === 0
    ).length;

    Swal.fire({
        title: `ลบกลุ่ม "${escapeHtml(group.cleanName)}"?`,
        text: billCount > 0
            ? `บิลย่อยทั้งหมด ${billCount} รายการในกลุ่มนี้จะถูกลบออกไปด้วย (กู้คืนไม่ได้)`
            : 'ต้องการลบกลุ่มนี้ใช่หรือไม่?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#dc3545',
        confirmButtonText: 'ลบกลุ่ม',
        cancelButtonText: 'ยกเลิก'
    }).then(result => {
        if (result.isConfirmed) {
            submitSubGroupAction({
                action: 'deleteSubGroup',
                tripId: localStorage.getItem('currentTripId'),
                groupId: group.id,
                requestUserId: currentUser.userId || ''
            }, 'ลบกลุ่มย่อยเรียบร้อย');
        }
    });
};

// 3) เพิ่ม / แก้ไข บิลย่อยภายในกลุ่มที่ระบุ
window.openSubBillModal = function(groupId, billId = null) {
    const { currentUser, userName, isAdmin } = getCurrentAuthContext();
    const group = getSubGroups().find(g => g.id === Number(groupId));
    if (!group) return Swal.fire('แจ้งเตือน', 'ไม่พบข้อมูลกลุ่มนี้', 'error');

    const isEdit = billId !== null;
    let item = null;

    if (isEdit) {
        const expObj = expensesData.find(e => Number(e.id) === Number(billId));
        if (!expObj) return Swal.fire('แจ้งเตือน', 'ไม่พบบิลย่อยนี้', 'error');
        item = parseSubBillItem(expObj, group.cleanName);
        const canManageBill = isAdmin || (item.effectiveCreator !== '' && item.effectiveCreator === userName);
        if (!canManageBill) return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะคนสร้างบิลหรือแอดมินเท่านั้นที่แก้ไขได้', 'warning');
    } else {
        const canManageGroup = isAdmin || (group.creator !== '' && group.creator === userName);
        if (!canManageGroup) return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะคนสร้างกลุ่มหรือแอดมินเท่านั้นที่เพิ่มบิลได้', 'warning');
    }

    const peopleInGroupCount = membersData.filter(m => m.isActive && !group.excluded.includes(m.name)).length;
    const rawDefaultIcon = isEdit ? item.icon : 'bi-ticket-perforated';
    const defaultIcon = SUB_BILL_TYPES.some(t => t.icon === rawDefaultIcon) ? rawDefaultIcon : 'bi-receipt';
    const defaultAmount = isEdit ? item.totalAmount : '';
    const defaultNote = isEdit ? extractSubBillNote(item.itemTitle, item.icon) : '';
    const defaultPayer = isEdit ? (item.payer || userName) : userName;

    let payerCandidates = membersData.filter(m => m.isActive);
    if (defaultPayer && !payerCandidates.some(m => m.name === defaultPayer)) {
        payerCandidates.push({ name: defaultPayer, isActive: false });
    }
    const payerOptionsHTML = payerCandidates.map(m => `
        <option value="${escapeHtml(m.name)}" ${m.name === defaultPayer ? 'selected' : ''}>
            ${escapeHtml(m.name)}${!m.isActive ? ' (ยกเลิกทริป)' : ''}
        </option>
    `).join('');

    Swal.fire({
        title: isEdit ? '✏️ แก้ไขบิลย่อย' : '➕ เพิ่มบิลย่อย',
        html: `
            <h6 class="text-primary fw-bold mb-3">${escapeHtml(group.cleanName)}</h6>

            <div class="text-start mb-3">
                <label class="small fw-bold text-muted mb-2">ประเภทค่าใช้จ่าย</label>
                <div class="d-flex flex-wrap gap-2 justify-content-center">
                    ${SUB_BILL_TYPES.map(t => renderSubBillIconRadio(t.icon, t.label, defaultIcon)).join('')}
                </div>
            </div>

            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">ยอดเงินรวม (บาท)</label>
                <input type="number" id="sub-bill-amount" class="form-control form-control-lg text-center fw-bold text-danger" placeholder="0" value="${defaultAmount}">
            </div>

            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">รายละเอียดเพิ่มเติม (ถ้ามี)</label>
                <input type="text" id="sub-bill-note" class="form-control" placeholder="เช่น ปตท. มอเตอร์เวย์, รอบ 2" value="${escapeHtml(defaultNote)}">
            </div>

            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">คนสำรองจ่าย</label>
                <select id="sub-bill-payer" class="form-select">${payerOptionsHTML}</select>
            </div>

            <div class="alert alert-info small text-start mt-3 mb-0 p-2 border-0 shadow-sm">
                <i class="bi bi-info-circle-fill"></i> ยอดนี้จะถูกแยกไว้ในกลุ่ม <b>${escapeHtml(group.cleanName)}</b> และหารเฉลี่ยกับสมาชิกในกลุ่ม (${peopleInGroupCount} คน) ไม่ไปปนกับกองกลางหลัก
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: isEdit ? 'บันทึกการแก้ไข' : 'บันทึกบิล',
        cancelButtonText: 'ยกเลิก',
        didOpen: () => {
            const typeBtns = document.querySelectorAll('.sub-bill-type-btn');
            document.querySelectorAll('input[name="subBillType"]').forEach(radio => {
                radio.addEventListener('change', function() {
                    typeBtns.forEach(btn => {
                        btn.classList.replace('btn-primary', 'btn-outline-secondary');
                        btn.classList.remove('text-white', 'shadow-sm');
                    });
                    this.parentElement.classList.replace('btn-outline-secondary', 'btn-primary');
                    this.parentElement.classList.add('text-white', 'shadow-sm');
                });
            });
        },
        preConfirm: () => {
            const amount = parseFloat(document.getElementById('sub-bill-amount').value);
            const note = document.getElementById('sub-bill-note').value.trim();
            const payer = document.getElementById('sub-bill-payer').value;
            const iconRadio = document.querySelector('input[name="subBillType"]:checked');
            const icon = iconRadio ? iconRadio.value : 'bi-receipt';

            if (!amount || amount <= 0) {
                Swal.showValidationMessage('กรุณาใส่ยอดเงินที่มากกว่า 0 ครับ!');
                return false;
            }
            if (note.includes('|')) {
                Swal.showValidationMessage('รายละเอียดห้ามมีเครื่องหมาย | ครับ');
                return false;
            }
            if (!payer) {
                Swal.showValidationMessage('กรุณาเลือกคนสำรองจ่ายด้วยครับ!');
                return false;
            }

            const typeName = getSubBillTypeLabel(icon);
            const fullExpenseName = note ? `${typeName} (${note})` : typeName;

            if (isEdit) {
                return {
                    action: 'updateSubBill',
                    tripId: localStorage.getItem('currentTripId'),
                    billId: item.id,
                    payer: payer,
                    expenseName: fullExpenseName,
                    amount: amount,
                    icon: icon,
                    requestUserId: currentUser.userId || ''
                };
            }

            return {
                action: 'addTravelExpense',
                tripId: localStorage.getItem('currentTripId'),
                groupId: group.id,
                payer: payer,
                expenseName: fullExpenseName,
                amount: amount,
                icon: icon,
                requestUserId: currentUser.userId || ''
            };
        }
    }).then(result => {
        if (result.isConfirmed) {
            submitSubGroupAction(result.value, isEdit ? 'แก้ไขบิลย่อยเรียบร้อย' : 'เพิ่มบิลย่อยเรียบร้อย');
        }
    });
};

// 4) ลบบิลย่อย 1 รายการ
window.deleteSubBill = function(billId) {
    const { currentUser, userName, isAdmin } = getCurrentAuthContext();
    const expObj = expensesData.find(e => Number(e.id) === Number(billId));
    if (!expObj) return Swal.fire('แจ้งเตือน', 'ไม่พบบิลย่อยนี้', 'error');

    const group = findMatchingSubGroup(expObj);
    if (!group) return Swal.fire('แจ้งเตือน', 'ไม่พบกลุ่มของบิลนี้', 'error');

    const item = parseSubBillItem(expObj, group.cleanName);
    const canManageBill = isAdmin || (item.effectiveCreator !== '' && item.effectiveCreator === userName);
    if (!canManageBill) return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะคนสร้างบิลหรือแอดมินเท่านั้นที่ลบได้', 'warning');

    Swal.fire({
        title: 'ลบบิลย่อยนี้?',
        text: `${item.itemTitle} (฿${item.totalAmount.toLocaleString()})`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#dc3545',
        confirmButtonText: 'ลบบิล',
        cancelButtonText: 'ยกเลิก'
    }).then(result => {
        if (result.isConfirmed) {
            submitSubGroupAction({
                action: 'deleteSubBill',
                tripId: localStorage.getItem('currentTripId'),
                billId: item.id,
                requestUserId: currentUser.userId || ''
            }, 'ลบบิลย่อยเรียบร้อย');
        }
    });
};

// 5) ตัวกลางส่งคำสั่งไปยัง Google Apps Script
function submitSubGroupAction(payload, successMsg) {
    Swal.fire({ title: 'กำลังบันทึกข้อมูล...', html: 'รอสักครู่นะครับ 💨', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    fetch(API_URL, { method: 'POST', body: JSON.stringify(payload), redirect: 'follow' })
        .then(r => r.json())
        .then(res => {
            if (res.status === 'success') {
                Swal.fire('สำเร็จ!', successMsg || 'อัปเดตข้อมูลเรียบร้อย', 'success');
                syncAppData(false);
            } else {
                Swal.fire('ไม่สำเร็จ', res.message || 'เกิดข้อผิดพลาดบางอย่าง', 'error');
            }
        })
        .catch(() => {
            Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error');
        });
}

// 6) กดติ๊กสลับ จ่ายแล้ว / ยังไม่จ่าย สำหรับบิลย่อยรายคน
window.handleToggleSubPay = async function(btnEl) {
    const billId = Number(btnEl.dataset.billId);
    const memberName = btnEl.dataset.member;
    const nextIsPaid = btnEl.dataset.nextPaid === 'true';
    const inFlightKey = `${billId}::${memberName}`;

    if (__subPayInFlight.has(inFlightKey)) return;
    __subPayInFlight.add(inFlightKey);
    renderFundData();

    const { currentUser } = getCurrentAuthContext();

    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'toggleSubBillPayment',
                tripId: localStorage.getItem('currentTripId'),
                billId: billId,
                memberName: memberName,
                isPaid: nextIsPaid,
                requestUserId: currentUser.userId || ''
            }),
            redirect: 'follow'
        }).then(r => r.json());

        if (res.status === 'success') {
            const idx = subGroupPaymentsData.findIndex(
                p => Number(p.billId) === billId && p.memberName === memberName
            );
            const record = {
                billId: billId,
                memberName: memberName,
                isPaid: nextIsPaid,
                updatedBy: res.updatedBy || '',
                updatedAt: res.updatedAt || ''
            };
            if (idx >= 0) subGroupPaymentsData[idx] = record;
            else subGroupPaymentsData.push(record);
        } else {
            Swal.fire('ไม่สำเร็จ', res.message || 'ไม่สามารถอัปเดตสถานะการจ่ายได้', 'error');
        }
    } catch (err) {
        Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error');
    } finally {
        __subPayInFlight.delete(inFlightKey);
        renderFundData();
    }
};

// 🚀 เดินเครื่องยนต์ Super Engine ทันทีที่โหลดหน้าเว็บเสร็จ
setTimeout(() => {
    syncAppData(false);
}, 500);

// =========================================================
// 📝 ระบบเพิ่ม/แก้ไข/ลบ & คืนเงิน บิลกองกลางหลัก (Admin Only)
// =========================================================
window.openMainBillModal = function(billId = null) {
    const { currentUser, userName, isFinanceManager } = getCurrentAuthContext();
    let isEdit = billId !== null;
    let expObj = isEdit ? expensesData.find(e => Number(e.id) === Number(billId)) : null;
    if (isEdit && !expObj) return Swal.fire('แจ้งเตือน', 'ไม่พบบิลนี้', 'error');

    let meta = isEdit
        ? getMainBillMeta(billId)
        : {
            payerName: '', reimburseMode: 'fund', isReimbursed: false, receiptUrl: '',
            billStage: 'actual', splitMode: 'equal', splitDataJson: '', depositRefunded: 0, depositNote: ''
        };
    const isBillPayer = isEdit && meta.reimburseMode !== 'fund' && meta.payerName !== '' && meta.payerName === userName;
    if (!isFinanceManager && !isBillPayer) {
        return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะแอดมิน เหรัญญิก หรือคนสำรองจ่ายของบิลนี้เท่านั้นที่แก้ไขได้', 'warning');
    }

    let defaultName = isEdit ? expObj.name : "";
    let defaultAmount = isEdit ? Math.round(Number(expObj.totalAmount) || 0) : "";
    let defaultIcon = isEdit ? expObj.icon : "bi-house";
    let isMemberSource = meta.reimburseMode !== 'fund';
    let defaultMode = meta.reimburseMode === 'reimburse' ? 'reimburse' : 'offset';
    let defaultPayer = meta.payerName || userName;
    let defaultStage = meta.billStage === 'estimate' ? 'estimate' : 'actual';
    let defaultSplitMode = ['equal', 'ratio', 'exact'].includes(meta.splitMode) ? meta.splitMode : 'equal';
    let existingReceiptUrl = getSafeHttpUrl(meta.receiptUrl);
    let pendingReceiptObj = null;

    // เก็บค่าที่กรอกค้างไว้แยกตามโหมด ป้องกันค่าหายเวลาสลับโหมดหรือติ๊กคน
    const existingSplitObj = parseSplitDataJson(meta.splitDataJson);
    const ratioDraft = {};
    const exactDraft = {};
    membersData.forEach(m => {
        if (defaultSplitMode === 'ratio' && existingSplitObj[m.name] !== undefined) {
            ratioDraft[m.name] = existingSplitObj[m.name];
        } else {
            ratioDraft[m.name] = 1;
        }
        if (defaultSplitMode === 'exact' && existingSplitObj[m.name] !== undefined) {
            exactDraft[m.name] = existingSplitObj[m.name];
        } else {
            exactDraft[m.name] = '';
        }
    });

    let payerCandidates = membersData.filter(m => m.isActive);
    if (defaultPayer && !payerCandidates.some(m => m.name === defaultPayer)) {
        payerCandidates.push({ name: defaultPayer, isActive: false });
    }
    const payerOptionsHTML = payerCandidates.map(m => `
        <option value="${escapeHtml(m.name)}" ${m.name === defaultPayer ? 'selected' : ''}>
            ${escapeHtml(m.name)}${!m.isActive ? ' (ยกเลิกทริป)' : ''}
        </option>
    `).join('');

    const fundingSourceHTML = isFinanceManager ? `
        <div class="text-start mb-3 bg-light p-2 rounded-3 border">
            <label class="small fw-bold text-muted mb-2"><i class="bi bi-wallet2"></i> แหล่งเงินที่จ่าย</label>
            <div class="d-flex gap-2 mb-2">
                <label class="btn btn-sm flex-fill ${!isMemberSource ? 'btn-primary text-white shadow-sm' : 'btn-outline-secondary'} main-source-btn">
                    <input type="radio" name="mainFundingSource" value="fund" class="d-none" ${!isMemberSource ? 'checked' : ''}>
                    จ่ายจากเงินกองกลาง
                </label>
                <label class="btn btn-sm flex-fill ${isMemberSource ? 'btn-primary text-white shadow-sm' : 'btn-outline-secondary'} main-source-btn">
                    <input type="radio" name="mainFundingSource" value="member" class="d-none" ${isMemberSource ? 'checked' : ''}>
                    เพื่อนสำรองจ่าย
                </label>
            </div>

            <div id="main-payer-section" class="${isMemberSource ? '' : 'd-none'} pt-2 border-top">
                <label class="small fw-bold text-muted mb-1">ใครเป็นคนสำรองจ่าย?</label>
                <select id="main-bill-payer" class="form-select form-select-sm mb-2">${payerOptionsHTML}</select>

                <label class="small fw-bold text-muted mb-1">วิธีเคลียร์เงินคืนให้คนจ่าย</label>
                <div class="d-flex flex-column gap-2">
                    <label class="border rounded-2 p-2 bg-white small" style="cursor:pointer;">
                        <input type="radio" name="mainReimburseMode" value="offset" class="form-check-input me-2" ${defaultMode === 'offset' ? 'checked' : ''}>
                        <b>หักกลบกับยอดกองกลางส่วนตัวอัตโนมัติ</b>
                        <div class="text-muted ms-4" style="font-size:0.7rem;">ลดยอดค้างกองกลางของคนจ่ายทันที ถ้าจ่ายเกินจะขึ้น "ได้คืน"</div>
                    </label>
                    <label class="border rounded-2 p-2 bg-white small" style="cursor:pointer;">
                        <input type="radio" name="mainReimburseMode" value="reimburse" class="form-check-input me-2" ${defaultMode === 'reimburse' ? 'checked' : ''}>
                        <b>แยกคืนเงินเต็มจำนวน (พร้อมปุ่มติ๊กคืนเงินแล้ว)</b>
                        <div class="text-muted ms-4" style="font-size:0.7rem;">คนจ่ายยังโอนส่วนแบ่งตามปกติ และกองกลางโอนคืนเต็มยอดบิล</div>
                    </label>
                </div>
            </div>
        </div>
    ` : `
        <div class="text-start mb-3 bg-light p-2 rounded-3 border small">
            <i class="bi bi-wallet2 text-primary me-1"></i><b>แหล่งเงิน:</b> คุณสำรองจ่าย (${meta.reimburseMode === 'offset' ? 'หักกลบยอดอัตโนมัติ' : 'แยกคืนเงินเต็มจำนวน'})
            <div class="text-muted" style="font-size:0.7rem;">*การเปลี่ยนคนสำรองจ่าย/โหมดคืนเงิน สงวนสิทธิ์แอดมินและเหรัญญิก (ลบบิลเฉพาะแอดมิน)</div>
        </div>
    `;

    let membersHTML = membersData.map(m => {
        let isChecked = isEdit ? !expObj.excluded.includes(m.name) : m.isActive;
        let btnClass = isChecked ? 'btn-primary shadow-sm' : 'btn-outline-primary';
        return `
            <label class="btn btn-sm ${btnClass} m-1 rounded-pill" style="cursor:pointer;">
                <input type="checkbox" class="d-none main-member-checkbox" value="${escapeHtml(m.name)}" ${isChecked ? 'checked' : ''}>
                <i class="bi bi-person"></i> ${escapeHtml(m.name)}
            </label>
        `;
    }).join('');

    const depositEditHintHTML = (isEdit && expObj.icon === 'bi-shield-check' && meta.depositRefunded > 0)
        ? `<div class="text-primary mt-1" style="font-size:0.7rem;"><i class="bi bi-info-circle me-1"></i>บิลนี้มีบันทึกคืนเงินประกันแล้ว ฿${meta.depositRefunded.toLocaleString()} (ไม่ต้องแก้ยอดมัดจำเดิมเป็น 0 ให้แก้ที่ปุ่ม "แก้ไขยอดคืนประกัน")</div>`
        : '';

    Swal.fire({
        title: isEdit ? '✏️ แก้ไขบิลกองกลาง' : '📝 เพิ่มบิลกองกลาง',
        width: '500px',
        html: `
            <div class="text-start mb-3">
                <label class="small fw-bold text-muted mb-2">ประเภท / ไอคอน</label>
                <div class="d-flex flex-wrap gap-2 justify-content-center">
                    ${renderIconRadio('bi-house', 'ที่พัก', defaultIcon)}
                    ${renderIconRadio('bi-shop', 'อาหาร', defaultIcon)}
                    ${renderIconRadio('bi-ticket-perforated-fill', 'กิจกรรม', defaultIcon)}
                    ${renderIconRadio('bi-cup-straw', 'เครื่องดื่ม', defaultIcon)}
                    ${renderIconRadio('bi-cart3', 'ซื้อของ', defaultIcon)}
                    ${renderIconRadio('bi-shield-check', 'เงินประกัน', defaultIcon)}
                    ${renderIconRadio('bi-file-check', 'อื่นๆ', defaultIcon)}
                </div>
            </div>

            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">สถานะบิล</label>
                <div class="d-flex gap-2">
                    <label class="btn btn-sm flex-fill ${defaultStage === 'actual' ? 'btn-success text-white shadow-sm' : 'btn-outline-secondary'} main-stage-btn">
                        <input type="radio" name="mainBillStage" value="actual" class="d-none" ${defaultStage === 'actual' ? 'checked' : ''}>
                        <i class="bi bi-check-circle me-1"></i>จ่ายจริง (คิดยอดเก็บ)
                    </label>
                    <label class="btn btn-sm flex-fill ${defaultStage === 'estimate' ? 'btn-warning text-dark shadow-sm' : 'btn-outline-secondary'} main-stage-btn">
                        <input type="radio" name="mainBillStage" value="estimate" class="d-none" ${defaultStage === 'estimate' ? 'checked' : ''}>
                        <i class="bi bi-clock-history me-1"></i>ประมาณการ (ยังไม่เก็บ)
                    </label>
                </div>
                <div id="main-stage-hint" class="text-warning-emphasis mt-1 ${defaultStage === 'estimate' ? '' : 'd-none'}" style="font-size:0.68rem;">
                    *บิลประมาณการจะแสดงบนหน้าทริป แต่ยังไม่นำไปคิดยอดค้างจ่ายหรือหักกระเป๋าเงินจริงจนกว่าจะเปลี่ยนเป็น "จ่ายจริง"
                </div>
            </div>

            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">ชื่อรายการ (บิล)</label>
                <input type="text" id="main-bill-name" class="form-control fw-bold text-dark" placeholder="เช่น มัดจำบ้าน, ค่าหมูกระทะ" value="${escapeHtml(defaultName)}">
            </div>
            <div class="text-start mb-3">
                <label class="small fw-bold text-muted mb-1">ยอดเงินรวมทั้งหมด (จำนวนเต็มบาท)</label>
                <input type="number" step="1" id="main-bill-amount" class="form-control form-control-lg text-center fw-bold text-success" placeholder="0" value="${defaultAmount}">
                ${depositEditHintHTML}
            </div>

            ${fundingSourceHTML}

            <div class="text-start mb-3 bg-light p-2 rounded-3 border">
                <label class="small fw-bold text-muted mb-1"><i class="bi bi-people-fill"></i> ใครต้องหารบิลนี้บ้าง?</label><br>
                <div class="d-flex flex-wrap mb-2">${membersHTML}</div>

                <div class="pt-2 border-top">
                    <label class="small fw-bold text-muted mb-1"><i class="bi bi-sliders"></i> โหมดการหาร</label>
                    <div class="d-flex gap-1 mb-2">
                        <label class="btn btn-sm flex-fill ${defaultSplitMode === 'equal' ? 'btn-primary text-white shadow-sm' : 'btn-outline-secondary'} main-split-btn" style="font-size:0.74rem;">
                            <input type="radio" name="mainSplitMode" value="equal" class="d-none" ${defaultSplitMode === 'equal' ? 'checked' : ''}>
                            หารเท่ากัน
                        </label>
                        <label class="btn btn-sm flex-fill ${defaultSplitMode === 'ratio' ? 'btn-primary text-white shadow-sm' : 'btn-outline-secondary'} main-split-btn" style="font-size:0.74rem;">
                            <input type="radio" name="mainSplitMode" value="ratio" class="d-none" ${defaultSplitMode === 'ratio' ? 'checked' : ''}>
                            ตามสัดส่วน
                        </label>
                        <label class="btn btn-sm flex-fill ${defaultSplitMode === 'exact' ? 'btn-primary text-white shadow-sm' : 'btn-outline-secondary'} main-split-btn" style="font-size:0.74rem;">
                            <input type="radio" name="mainSplitMode" value="exact" class="d-none" ${defaultSplitMode === 'exact' ? 'checked' : ''}>
                            ระบุยอดรายคน
                        </label>
                    </div>
                    <div id="main-split-tools" class="d-none mb-2 text-end">
                        <button type="button" class="btn btn-sm btn-outline-primary rounded-pill py-0 px-2" id="btn-fill-equal-exact" style="font-size:0.7rem;">
                            <i class="bi bi-magic me-1"></i>เติมยอดหารเท่ากันให้ก่อน
                        </button>
                    </div>
                    <div id="main-split-inputs-box" class="d-none" style="max-height:210px;overflow-y:auto;"></div>
                    <div id="main-split-summary" class="small mt-1"></div>
                </div>
            </div>

            <div class="text-start mb-1 bg-light p-2 rounded-3 border">
                <label class="small fw-bold text-muted mb-1"><i class="bi bi-file-earmark-image"></i> รูปใบเสร็จ/สลิปมัดจำ (ไม่บังคับ)</label>
                ${existingReceiptUrl ? `
                    <div id="main-existing-receipt" class="mb-2 d-flex align-items-center justify-content-between bg-white p-2 rounded-2 border">
                        <a href="${escapeHtml(existingReceiptUrl)}" target="_blank" rel="noopener" class="small text-decoration-none"><i class="bi bi-image me-1"></i>ดูใบเสร็จเดิม</a>
                        <label class="small text-danger mb-0" style="cursor:pointer;">
                            <input type="checkbox" id="main-remove-receipt" class="form-check-input me-1">ลบรูปเดิม
                        </label>
                    </div>
                ` : ''}
                <input type="file" id="main-bill-receipt-file" class="form-control form-control-sm" accept="image/jpeg,image/png,image/webp">
                <img id="main-bill-receipt-preview" class="img-fluid rounded-2 border mt-2 d-none" style="max-height:140px;object-fit:contain;background:#fff;">
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'บันทึกบิล',
        cancelButtonText: 'ยกเลิก',
        didOpen: () => {
            const amountInput = document.getElementById('main-bill-amount');
            const splitBox = document.getElementById('main-split-inputs-box');
            const splitTools = document.getElementById('main-split-tools');
            const splitSummary = document.getElementById('main-split-summary');
            const stageHint = document.getElementById('main-stage-hint');

            const getSelectedMembers = () => Array.from(document.querySelectorAll('.main-member-checkbox:checked')).map(c => c.value);
            const getCurrentSplitMode = () => document.querySelector('input[name="mainSplitMode"]:checked').value;

            function updateSplitSummaryAndPreviews() {
                const mode = getCurrentSplitMode();
                const selected = getSelectedMembers();
                const rawTotal = parseFloat(amountInput.value);
                const totalInt = (!isNaN(rawTotal) && rawTotal >= 0) ? Math.round(rawTotal) : 0;

                if (selected.length === 0) {
                    splitSummary.innerHTML = `<span class="text-danger">กรุณาเลือกคนหารอย่างน้อย 1 คน</span>`;
                    return;
                }

                if (mode === 'equal') {
                    const shareMap = allocateIntegerByWeights(totalInt, selected.map(name => ({ name, weight: 1 })));
                    const vals = Object.values(shareMap);
                    const minVal = vals.length ? Math.min(...vals) : 0;
                    const maxVal = vals.length ? Math.max(...vals) : 0;
                    const rangeText = minVal === maxVal
                        ? `คนละ <b>฿${minVal.toLocaleString()}</b>`
                        : `คนละ <b>฿${minVal.toLocaleString()}–฿${maxVal.toLocaleString()}</b> (เกลี่ยเศษ 1 บาทให้รวมตรงยอดบิล)`;
                    splitSummary.innerHTML = `<span class="text-muted">${rangeText} • รวม ${selected.length} คน</span>`;
                    return;
                }

                if (mode === 'ratio') {
                    const entries = selected.map(name => ({
                        name,
                        weight: (isFinite(Number(ratioDraft[name])) && Number(ratioDraft[name]) > 0) ? Number(ratioDraft[name]) : 0
                    }));
                    const totalWeight = entries.reduce((s, e) => s + e.weight, 0);
                    const shareMap = allocateIntegerByWeights(totalInt, entries);

                    selected.forEach((name, idx) => {
                        const previewEl = document.getElementById(`split-preview-${idx}`);
                        if (previewEl) previewEl.innerText = `= ฿${(shareMap[name] || 0).toLocaleString()}`;
                    });

                    if (totalInt > 0 && totalWeight <= 0) {
                        splitSummary.innerHTML = `<span class="text-danger">กรุณาระบุสัดส่วนมากกว่า 0 อย่างน้อย 1 คน</span>`;
                    } else {
                        splitSummary.innerHTML = `<span class="text-muted">รวมน้ำหนัก <b>${totalWeight}</b> • ปัดเต็มบาทให้รวมตรง ฿${totalInt.toLocaleString()}</span>`;
                    }
                    return;
                }

                // exact
                const sumExact = selected.reduce((s, name) => s + (Math.round(Number(exactDraft[name])) || 0), 0);
                const diff = totalInt - sumExact;
                if (diff === 0) {
                    splitSummary.innerHTML = `<span class="text-success fw-bold">กรอกครบพอดี ฿${sumExact.toLocaleString()} / ฿${totalInt.toLocaleString()} ✓</span>`;
                } else if (diff > 0) {
                    splitSummary.innerHTML = `<span class="text-warning-emphasis fw-bold">กรอกแล้ว ฿${sumExact.toLocaleString()} / ฿${totalInt.toLocaleString()} (ขาดอีก ฿${diff.toLocaleString()})</span>`;
                } else {
                    splitSummary.innerHTML = `<span class="text-danger fw-bold">กรอกแล้ว ฿${sumExact.toLocaleString()} / ฿${totalInt.toLocaleString()} (เกินไป ฿${Math.abs(diff).toLocaleString()})</span>`;
                }
            }

            function renderSplitInputs() {
                const mode = getCurrentSplitMode();
                const selected = getSelectedMembers();

                if (mode === 'equal') {
                    splitBox.classList.add('d-none');
                    splitTools.classList.add('d-none');
                    splitBox.innerHTML = '';
                    updateSplitSummaryAndPreviews();
                    return;
                }

                splitBox.classList.remove('d-none');
                if (mode === 'exact') splitTools.classList.remove('d-none');
                else splitTools.classList.add('d-none');

                splitBox.innerHTML = selected.map((name, idx) => {
                    if (mode === 'ratio') {
                        const val = ratioDraft[name] !== undefined ? ratioDraft[name] : 1;
                        return `
                            <div class="d-flex align-items-center justify-content-between bg-white border rounded-2 px-2 py-1 mb-1 gap-2">
                                <span class="small fw-bold text-dark text-truncate" style="max-width:42%;">${escapeHtml(name)}</span>
                                <div class="d-flex align-items-center gap-1 flex-shrink-0">
                                    <span class="text-muted" style="font-size:0.7rem;">ส่วน:</span>
                                    <input type="number" step="0.5" min="0" class="form-control form-control-sm text-end split-val-input"
                                        style="width:70px;" data-member="${escapeHtml(name)}" value="${val}">
                                    <span class="small text-primary fw-bold text-end" style="min-width:68px;" id="split-preview-${idx}">= ฿0</span>
                                </div>
                            </div>
                        `;
                    }
                    const val = exactDraft[name] !== undefined ? exactDraft[name] : '';
                    return `
                        <div class="d-flex align-items-center justify-content-between bg-white border rounded-2 px-2 py-1 mb-1 gap-2">
                            <span class="small fw-bold text-dark text-truncate" style="max-width:52%;">${escapeHtml(name)}</span>
                            <div class="input-group input-group-sm" style="width:130px;">
                                <span class="input-group-text">฿</span>
                                <input type="number" step="1" min="0" class="form-control text-end fw-bold split-val-input"
                                    data-member="${escapeHtml(name)}" value="${val}" placeholder="0">
                            </div>
                        </div>
                    `;
                }).join('');

                updateSplitSummaryAndPreviews();
            }

            // Event delegation กันคีย์บอร์ดหลุดโฟกัสตอนพิมพ์
            splitBox.addEventListener('input', function(e) {
                const target = e.target;
                if (!target.classList.contains('split-val-input')) return;
                const memberName = target.dataset.member;
                const mode = getCurrentSplitMode();
                if (mode === 'ratio') ratioDraft[memberName] = target.value;
                else exactDraft[memberName] = target.value;
                updateSplitSummaryAndPreviews();
            });

            document.getElementById('btn-fill-equal-exact').addEventListener('click', () => {
                const selected = getSelectedMembers();
                const rawTotal = parseFloat(amountInput.value);
                const totalInt = (!isNaN(rawTotal) && rawTotal >= 0) ? Math.round(rawTotal) : 0;
                const shareMap = allocateIntegerByWeights(totalInt, selected.map(name => ({ name, weight: 1 })));
                selected.forEach(name => { exactDraft[name] = shareMap[name]; });
                renderSplitInputs();
            });

            amountInput.addEventListener('input', updateSplitSummaryAndPreviews);

            // สลับไอคอน
            const typeBtns = document.querySelectorAll('.main-type-btn');
            document.querySelectorAll('input[name="mainType"]').forEach(radio => {
                radio.addEventListener('change', function() {
                    typeBtns.forEach(btn => {
                        btn.classList.replace('btn-primary', 'btn-outline-secondary');
                        btn.classList.remove('text-white', 'shadow-sm');
                    });
                    this.parentElement.classList.replace('btn-outline-secondary', 'btn-primary');
                    this.parentElement.classList.add('text-white', 'shadow-sm');
                });
            });

            // สลับสถานะบิล (จริง vs ประมาณการ)
            const stageBtns = document.querySelectorAll('.main-stage-btn');
            document.querySelectorAll('input[name="mainBillStage"]').forEach(radio => {
                radio.addEventListener('change', function() {
                    stageBtns.forEach(btn => {
                        btn.classList.remove('btn-success', 'btn-warning', 'text-white', 'text-dark', 'shadow-sm');
                        btn.classList.add('btn-outline-secondary');
                    });
                    this.parentElement.classList.remove('btn-outline-secondary');
                    if (this.value === 'actual') {
                        this.parentElement.classList.add('btn-success', 'text-white', 'shadow-sm');
                        stageHint.classList.add('d-none');
                    } else {
                        this.parentElement.classList.add('btn-warning', 'text-dark', 'shadow-sm');
                        stageHint.classList.remove('d-none');
                    }
                });
            });

            // สลับโหมดการหาร
            const splitBtns = document.querySelectorAll('.main-split-btn');
            document.querySelectorAll('input[name="mainSplitMode"]').forEach(radio => {
                radio.addEventListener('change', function() {
                    splitBtns.forEach(btn => {
                        btn.classList.replace('btn-primary', 'btn-outline-secondary');
                        btn.classList.remove('text-white', 'shadow-sm');
                    });
                    this.parentElement.classList.replace('btn-outline-secondary', 'btn-primary');
                    this.parentElement.classList.add('text-white', 'shadow-sm');
                    renderSplitInputs();
                });
            });

            // สลับแหล่งเงิน (เฉพาะแอดมิน/เหรัญญิก)
            const sourceBtns = document.querySelectorAll('.main-source-btn');
            const payerSection = document.getElementById('main-payer-section');
            document.querySelectorAll('input[name="mainFundingSource"]').forEach(radio => {
                radio.addEventListener('change', function() {
                    sourceBtns.forEach(btn => {
                        btn.classList.replace('btn-primary', 'btn-outline-secondary');
                        btn.classList.remove('text-white', 'shadow-sm');
                    });
                    this.parentElement.classList.replace('btn-outline-secondary', 'btn-primary');
                    this.parentElement.classList.add('text-white', 'shadow-sm');
                    if (this.value === 'member') payerSection.classList.remove('d-none');
                    else payerSection.classList.add('d-none');
                });
            });

            document.querySelectorAll('.main-member-checkbox').forEach(chk => {
                chk.addEventListener('change', function() {
                    if (this.checked) this.parentElement.classList.replace('btn-outline-primary', 'btn-primary');
                    else this.parentElement.classList.replace('btn-primary', 'btn-outline-primary');
                    renderSplitInputs();
                });
            });

            const fileInput = document.getElementById('main-bill-receipt-file');
            const previewImg = document.getElementById('main-bill-receipt-preview');
            if (fileInput) {
                fileInput.addEventListener('change', async function() {
                    if (!this.files || !this.files[0]) {
                        pendingReceiptObj = null;
                        previewImg.classList.add('d-none');
                        return;
                    }
                    try {
                        pendingReceiptObj = await compressImageFileToBase64(this.files[0], 1280, 0.78);
                        previewImg.src = pendingReceiptObj.dataUrl;
                        previewImg.classList.remove('d-none');
                    } catch (err) {
                        pendingReceiptObj = null;
                        this.value = '';
                        Swal.showValidationMessage(err.message);
                    }
                });
            }

            renderSplitInputs();
        },
        preConfirm: () => {
            let name = document.getElementById('main-bill-name').value.trim();
            let amount = parseFloat(document.getElementById('main-bill-amount').value);
            let icon = document.querySelector('input[name="mainType"]:checked').value;
            let billStage = document.querySelector('input[name="mainBillStage"]:checked').value;
            let splitMode = document.querySelector('input[name="mainSplitMode"]:checked').value;
            let selected = Array.from(document.querySelectorAll('.main-member-checkbox:checked')).map(c => c.value);
            let fundingSource = isFinanceManager ? document.querySelector('input[name="mainFundingSource"]:checked').value : 'member';
            let payerName = meta.payerName;
            let reimburseMode = meta.reimburseMode;

            if (!name) { Swal.showValidationMessage('กรอกชื่อรายการด้วยครับ!'); return false; }
            if (isNaN(amount) || amount < 0) { Swal.showValidationMessage('ใส่ยอดเงินให้ถูกต้องด้วยครับ!'); return false; }
            if (!Number.isInteger(amount)) { Swal.showValidationMessage('กรุณาระบุยอดเงินรวมเป็นจำนวนเต็มบาทเท่านั้นครับ'); return false; }
            if (selected.length === 0) { Swal.showValidationMessage('ต้องมีคนหารอย่างน้อย 1 คนครับ!'); return false; }

            let splitData = null;
            if (splitMode === 'ratio') {
                splitData = {};
                let totalWeight = 0;
                for (const mName of selected) {
                    const w = parseFloat(ratioDraft[mName]);
                    if (isNaN(w) || w < 0) {
                        Swal.showValidationMessage(`กรุณากรอกสัดส่วนของ ${mName} ให้ถูกต้อง`); return false;
                    }
                    splitData[mName] = w;
                    totalWeight += w;
                }
                if (amount > 0 && totalWeight <= 0) {
                    Swal.showValidationMessage('ต้องมีคนที่มีสัดส่วนมากกว่า 0 อย่างน้อย 1 คนครับ'); return false;
                }
            } else if (splitMode === 'exact') {
                splitData = {};
                let sumExact = 0;
                for (const mName of selected) {
                    const raw = exactDraft[mName] === '' ? 0 : Number(exactDraft[mName]);
                    if (!isFinite(raw) || raw < 0 || !Number.isInteger(raw)) {
                        Swal.showValidationMessage(`ยอดของ ${mName} ต้องเป็นจำนวนเต็มบาทที่ไม่ติดลบครับ`); return false;
                    }
                    splitData[mName] = raw;
                    sumExact += raw;
                }
                if (sumExact !== amount) {
                    Swal.showValidationMessage(`ผลรวมยอดรายคน (฿${sumExact.toLocaleString()}) ไม่เท่ากับยอดบิล (฿${amount.toLocaleString()})`); return false;
                }
            }

            if (isFinanceManager) {
                if (fundingSource === 'member') {
                    payerName = document.getElementById('main-bill-payer').value;
                    reimburseMode = document.querySelector('input[name="mainReimburseMode"]:checked').value;
                    if (!payerName) { Swal.showValidationMessage('กรุณาเลือกคนสำรองจ่ายด้วยครับ!'); return false; }
                } else {
                    payerName = '';
                    reimburseMode = 'fund';
                }
            }

            const removeReceiptEl = document.getElementById('main-remove-receipt');
            let excluded = membersData.filter(m => !selected.includes(m.name)).map(m => m.name);

            return {
                action: 'saveMainExpense',
                tripId: localStorage.getItem('currentTripId'),
                billId: billId,
                name: name,
                amount: amount,
                icon: icon,
                billStage: billStage,
                splitMode: splitMode,
                splitData: splitData,
                excluded: excluded,
                payerName: payerName,
                reimburseMode: reimburseMode,
                receiptImage: pendingReceiptObj ? {
                    base64: pendingReceiptObj.base64,
                    mimeType: pendingReceiptObj.mimeType,
                    fileName: pendingReceiptObj.fileName
                } : null,
                removeReceipt: !pendingReceiptObj && !!(removeReceiptEl && removeReceiptEl.checked),
                requestUserId: currentUser.userId || ''
            };
        }
    }).then(result => {
        if (result.isConfirmed) {
            Swal.fire({ title: 'กำลังบันทึกข้อมูล...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            fetch(API_URL, { method: 'POST', body: JSON.stringify(result.value), redirect: 'follow' })
                .then(r => r.json())
                .then(res => {
                    if (res.status === 'success') {
                        Swal.fire('สำเร็จ!', 'อัปเดตบิลกองกลางเรียบร้อย', 'success');
                        syncAppData(false);
                    } else {
                        Swal.fire('ไม่สำเร็จ', res.message || 'เกิดข้อผิดพลาดบางอย่าง', 'error');
                    }
                })
                .catch(() => Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error'));
        }
    });
};

window.deleteMainBill = function(billId) {
    const { currentUser, isAdmin } = getCurrentAuthContext();
    if (!isAdmin) return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะแอดมินเท่านั้นที่ลบบิลกองกลางหลักได้', 'warning');

    const expObj = expensesData.find(e => Number(e.id) === Number(billId));
    if (!expObj) return Swal.fire('แจ้งเตือน', 'ไม่พบบิลนี้', 'error');

    const txCount = transactionsData.filter(tx => Number(tx.billId) === Number(billId) && getTxStatusKey(tx) !== 'rejected').length;
    const warnText = txCount > 0
        ? `มีประวัติสลิปอ้างอิงบิลนี้ ${txCount} รายการ (ประวัติการโอนในชีต Transactions จะยังเก็บไว้ตามเดิม)`
        : `ยอดรวม ฿${Number(expObj.totalAmount || 0).toLocaleString()}`;

    Swal.fire({
        title: `ลบบิล "${escapeHtml(expObj.name)}"?`,
        text: warnText,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#dc3545',
        confirmButtonText: 'ลบบิล',
        cancelButtonText: 'ยกเลิก'
    }).then(result => {
        if (result.isConfirmed) {
            Swal.fire({ title: 'กำลังลบบิล...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            fetch(API_URL, {
                method: 'POST',
                body: JSON.stringify({
                    action: 'deleteMainBill',
                    tripId: localStorage.getItem('currentTripId'),
                    billId: Number(billId),
                    requestUserId: currentUser.userId || ''
                }),
                redirect: 'follow'
            })
                .then(r => r.json())
                .then(res => {
                    if (res.status === 'success') {
                        Swal.fire('สำเร็จ!', 'ลบบิลกองกลางเรียบร้อย', 'success');
                        syncAppData(false);
                    } else {
                        Swal.fire('ไม่สำเร็จ', res.message || 'เกิดข้อผิดพลาดบางอย่าง', 'error');
                    }
                })
                .catch(() => Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error'));
        }
    });
};

window.handleToggleMainReimburse = async function(btnEl) {
    const billId = Number(btnEl.dataset.billId);
    const nextIsReimbursed = btnEl.dataset.nextReimbursed === 'true';
    const key = String(billId);

    if (__mainReimbInFlight.has(key)) return;
    __mainReimbInFlight.add(key);
    renderFundData();

    const { currentUser } = getCurrentAuthContext();
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'toggleMainBillReimbursed',
                tripId: localStorage.getItem('currentTripId'),
                billId: billId,
                isReimbursed: nextIsReimbursed,
                requestUserId: currentUser.userId || ''
            }),
            redirect: 'follow'
        }).then(r => r.json());

        if (res.status === 'success') {
            const idx = mainBillMetaData.findIndex(m => Number(m.billId) === billId);
            if (idx >= 0) {
                mainBillMetaData[idx].isReimbursed = nextIsReimbursed;
                mainBillMetaData[idx].updatedBy = res.updatedBy || '';
            }
        } else {
            Swal.fire('ไม่สำเร็จ', res.message || 'ไม่สามารถอัปเดตสถานะคืนเงินได้', 'error');
        }
    } catch (err) {
        Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error');
    } finally {
        __mainReimbInFlight.delete(key);
        renderFundData();
    }
};

// กาง/พับ เช็กลิสต์คนจ่ายใต้บิลหลัก (จำสถานะข้ามการ re-render)
window.toggleMainBillChecklist = function(billId) {
    const key = String(billId);
    if (__openMainChecklists.has(key)) __openMainChecklists.delete(key);
    else __openMainChecklists.add(key);
    renderFundData();
};

// ติ๊กเลือกคนจ่าย / ยกเลิกติ๊กจ่ายด้วยมือ (Admin หรือคนสำรองจ่ายของบิลนั้น)
window.handleToggleMainMemberPaid = async function(btnEl) {
    const billId = Number(btnEl.dataset.billId);
    const memberName = btnEl.dataset.member;
    const nextIsPaid = btnEl.dataset.nextPaid === 'true';
    const key = `${billId}::${memberName}`;

    if (__mainPayTickInFlight.has(key)) return;
    __mainPayTickInFlight.add(key);
    renderFundData();

    const { currentUser } = getCurrentAuthContext();
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'toggleMainBillMemberPaid',
                tripId: localStorage.getItem('currentTripId'),
                billId: billId,
                memberName: memberName,
                isPaid: nextIsPaid,
                requestUserId: currentUser.userId || ''
            }),
            redirect: 'follow'
        }).then(r => r.json());

        if (res.status === 'success') {
            if (res.mode === 'added' && res.transaction) {
                transactionsData.push(res.transaction);
            } else if (res.mode === 'removed' && Array.isArray(res.removedTxIds)) {
                const rmSet = new Set(res.removedTxIds.map(String));
                transactionsData = transactionsData.filter(tx => !rmSet.has(String(tx.txId)));
            }
        } else {
            Swal.fire('ไม่สำเร็จ', res.message || 'ไม่สามารถอัปเดตสถานะการจ่ายได้', 'error');
        }
    } catch (err) {
        Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error');
    } finally {
        __mainPayTickInFlight.delete(key);
        renderFundData();
    }
};

// =========================================================
// ✅ คิวตรวจสอบสลิปกองกลาง (Admin และคนสำรองจ่าย)
// =========================================================
window.__slipReviewFilter = 'pending';
window.__slipReviewBillFilter = null;
window.__slipReviewGroups = [];

function getScopedSlipStatusForViewer(slip, isFinanceManager, myPayerBillIds) {
    if (isFinanceManager) return slip.statusKey;
    const myRows = slip.items.filter(it => myPayerBillIds.has(String(it.billId)));
    if (myRows.some(it => it.statusKey === 'pending')) return 'pending';
    if (myRows.some(it => it.statusKey === 'approved')) return 'approved';
    return 'rejected';
}

function buildSlipReviewHTML(filterKey, billFilterId) {
    const { userName, isFinanceManager } = getCurrentAuthContext();
    const myPayerBillIds = getMyMainPayerBillIds(userName);

    let scopedSlips = getGroupedSlips().filter(slip => {
        if (!isFinanceManager && !slip.items.some(it => myPayerBillIds.has(String(it.billId)))) return false;
        if (billFilterId !== null && !slip.items.some(it => Number(it.billId) === Number(billFilterId))) return false;
        return true;
    }).map(slip => {
        const myRows = isFinanceManager ? slip.items : slip.items.filter(it => myPayerBillIds.has(String(it.billId)));
        const actionableTxIds = myRows.map(it => it.txId);
        const actionableAmount = myRows.reduce((s, it) => s + it.amount, 0);
        const viewerStatusKey = getScopedSlipStatusForViewer(slip, isFinanceManager, myPayerBillIds);
        const isSelfTransferBlocked = !isFinanceManager && slip.transferBy === userName;
        const hasOtherBills = !isFinanceManager && myRows.length < slip.items.length;

        return {
            ...slip,
            actionableTxIds,
            actionableAmount,
            viewerStatusKey,
            isSelfTransferBlocked,
            hasOtherBills
        };
    });

    const counts = {
        pending: scopedSlips.filter(s => s.viewerStatusKey === 'pending').length,
        approved: scopedSlips.filter(s => s.viewerStatusKey === 'approved').length,
        rejected: scopedSlips.filter(s => s.viewerStatusKey === 'rejected').length
    };
    const filtered = scopedSlips.filter(s => s.viewerStatusKey === filterKey);
    window.__slipReviewGroups = filtered;

    const filterBanner = billFilterId !== null ? (() => {
        const targetExp = expensesData.find(e => Number(e.id) === Number(billFilterId));
        return `
            <div class="d-flex justify-content-between align-items-center bg-info-subtle text-info-emphasis rounded-pill px-3 py-1 mb-2 small">
                <span><i class="bi bi-funnel-fill me-1"></i>เฉพาะบิล: <b>${escapeHtml(targetExp ? targetExp.name : `#${billFilterId}`)}</b></span>
                <button type="button" class="btn btn-sm btn-link text-info-emphasis p-0 text-decoration-none fw-bold" onclick="window.openSlipReviewModal('${filterKey}', null)">แสดงทั้งหมด</button>
            </div>
        `;
    })() : '';

    const tabBtn = (key, label, activeCls) => `
        <button type="button" class="btn btn-sm flex-fill rounded-pill ${filterKey === key ? activeCls : 'btn-outline-secondary'}"
            onclick="window.openSlipReviewModal('${key}')">
            ${label} (${counts[key]})
        </button>
    `;

    let listHTML = '';
    if (filtered.length === 0) {
        listHTML = `<div class="text-center text-muted small py-4">ไม่มีสลิปในหมวดนี้</div>`;
    } else {
        listHTML = filtered.map((slip, idx) => {
            const safeUrl = getSafeHttpUrl(slip.slipUrl);
            const thumbUrl = getDrivePreviewUrl(safeUrl);

            const itemsHTML = slip.items.map(it => {
                const isMine = myPayerBillIds.has(String(it.billId));
                const stBadgeCls = it.statusKey === 'approved'
                    ? 'bg-success-subtle text-success'
                    : (it.statusKey === 'rejected' ? 'bg-danger-subtle text-danger' : 'bg-warning-subtle text-warning-emphasis');
                return `
                    <div class="d-flex justify-content-between align-items-center small py-1 ${!isFinanceManager && !isMine ? 'opacity-50' : ''}">
                        <span class="text-secondary">
                            • ${escapeHtml(it.paidFor)} — ${escapeHtml(it.billName)}
                            ${!isFinanceManager && isMine ? '<span class="badge bg-primary-subtle text-primary rounded-pill ms-1" style="font-size:0.62rem;">บิลของคุณ</span>' : ''}
                        </span>
                        <span class="d-flex align-items-center gap-1 flex-shrink-0">
                            <span class="badge ${stBadgeCls} rounded-pill" style="font-size:0.62rem;">${escapeHtml(it.statusLabel)}</span>
                            <span class="fw-bold text-dark">฿${it.amount.toLocaleString()}</span>
                        </span>
                    </div>
                `;
            }).join('');

            let actionsHTML = '';
            if (slip.isSelfTransferBlocked) {
                actionsHTML = `
                    <div class="mt-2 alert alert-secondary small py-1 px-2 mb-0 text-center">
                        <i class="bi bi-shield-lock me-1"></i>สลิปที่คุณโอนเอง — รอแอดมินเป็นผู้ตรวจสอบ
                    </div>
                `;
            } else if (slip.viewerStatusKey === 'pending') {
                const approveText = slip.hasOtherBills
                    ? `อนุมัติเฉพาะบิลคุณ (฿${slip.actionableAmount.toLocaleString()})`
                    : 'อนุมัติ';
                actionsHTML = `
                    ${slip.hasOtherBills ? `<div class="text-muted mt-1" style="font-size:0.66rem;">*สลิปนี้มีรายการบิลอื่นรวมอยู่ด้วย ปุ่มนี้จะอัปเดตเฉพาะบิลที่คุณเป็นคนสำรองจ่าย</div>` : ''}
                    <div class="d-flex gap-2 mt-2">
                        <button type="button" class="btn btn-sm btn-success flex-fill rounded-pill" onclick="window.reviewSlipGroupByIndex(${idx}, 'อนุมัติแล้ว')">
                            <i class="bi bi-check-lg me-1"></i>${approveText}
                        </button>
                        <button type="button" class="btn btn-sm btn-outline-danger flex-fill rounded-pill" onclick="window.reviewSlipGroupByIndex(${idx}, 'ปฏิเสธ')">
                            <i class="bi bi-x-lg me-1"></i>ปฏิเสธ
                        </button>
                    </div>
                `;
            } else {
                actionsHTML = `
                    <div class="mt-2 text-end">
                        <button type="button" class="btn btn-sm btn-outline-secondary rounded-pill px-3" style="font-size:0.72rem;" onclick="window.reviewSlipGroupByIndex(${idx}, 'รอตรวจสอบ')">
                            <i class="bi bi-arrow-counterclockwise me-1"></i>ส่งกลับเป็นรอตรวจสอบ${slip.hasOtherBills ? ' (เฉพาะบิลคุณ)' : ''}
                        </button>
                    </div>
                `;
            }

            return `
                <div class="border rounded-3 p-2 mb-2 bg-white text-start shadow-sm">
                    <div class="d-flex justify-content-between align-items-center mb-1">
                        <div>
                            <div class="fw-bold small text-dark"><i class="bi bi-person-circle text-primary me-1"></i>โอนโดย ${escapeHtml(slip.transferBy)}</div>
                            <div class="text-muted" style="font-size:0.68rem;">${escapeHtml(slip.timestamp)}</div>
                        </div>
                        <span class="fw-bold text-success fs-6">฿${slip.totalAmount.toLocaleString()}</span>
                    </div>
                    ${thumbUrl ? `<img src="${escapeHtml(thumbUrl)}" class="img-fluid rounded-2 border mb-2 w-100" style="max-height:160px;object-fit:contain;background:#f8f9fa;" onerror="this.classList.add('d-none')">` : ''}
                    ${safeUrl ? `<div class="mb-2"><a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline-primary rounded-pill py-0 px-2" style="font-size:0.72rem;"><i class="bi bi-box-arrow-up-right me-1"></i>เปิดดูรูปสลิปเต็ม</a></div>` : ''}
                    <div class="bg-light rounded-2 p-2">${itemsHTML}</div>
                    ${actionsHTML}
                </div>
            `;
        }).join('');
    }

    return `
        ${filterBanner}
        <div class="d-flex gap-1 mb-3">
            ${tabBtn('pending', 'รอตรวจ', 'btn-warning text-dark')}
            ${tabBtn('approved', 'อนุมัติแล้ว', 'btn-success')}
            ${tabBtn('rejected', 'ปฏิเสธ', 'btn-danger')}
        </div>
        <div style="max-height: 55vh; overflow-y: auto;">${listHTML}</div>
    `;
}

window.openSlipReviewModal = function(filterKey = null, billFilterId = undefined) {
    const { userName, isFinanceManager } = getCurrentAuthContext();
    const myPayerBillIds = getMyMainPayerBillIds(userName);
    if (!isFinanceManager && myPayerBillIds.size === 0) {
        return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะแอดมินหรือคนสำรองจ่ายเท่านั้นที่ตรวจสลิปได้', 'warning');
    }

    if (filterKey) window.__slipReviewFilter = filterKey;
    if (billFilterId !== undefined) window.__slipReviewBillFilter = billFilterId;

    const html = buildSlipReviewHTML(window.__slipReviewFilter, window.__slipReviewBillFilter);

    Swal.fire({
        title: isFinanceManager ? 'คิวตรวจสลิปกองกลาง' : 'คิวตรวจสลิปบิลของคุณ',
        html: html,
        showConfirmButton: false,
        showCloseButton: true,
        width: '480px'
    });
};

window.reviewSlipGroupByIndex = async function(idx, newStatus) {
    const slip = window.__slipReviewGroups[idx];
    if (!slip || !slip.actionableTxIds || slip.actionableTxIds.length === 0) return;

    const { currentUser } = getCurrentAuthContext();
    Swal.fire({ title: 'กำลังอัปเดตสถานะสลิป...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'reviewSlip',
                tripId: localStorage.getItem('currentTripId'),
                txIds: slip.actionableTxIds,
                status: newStatus,
                requestUserId: currentUser.userId || ''
            }),
            redirect: 'follow'
        }).then(r => r.json());

        if (res.status === 'success') {
            const txIdSet = new Set(slip.actionableTxIds.map(String));
            transactionsData.forEach(tx => {
                if (txIdSet.has(String(tx.txId))) {
                    tx.status = newStatus;
                }
            });
            renderFundData();
            window.openSlipReviewModal(window.__slipReviewFilter, window.__slipReviewBillFilter);
        } else {
            Swal.fire('ไม่สำเร็จ', res.message || 'อัปเดตสถานะไม่สำเร็จ', 'error');
        }
    } catch (err) {
        Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error');
    }
};

// ตัวช่วยสร้างปุ่ม Radio ไอคอน
function renderIconRadio(iconClass, label, defaultIcon) {
    let isChecked = iconClass === defaultIcon;
    let btnClass = isChecked ? 'btn-primary text-white shadow-sm' : 'btn-outline-secondary';
    return `
        <label class="btn ${btnClass} p-2 rounded-3 main-type-btn" style="width: 70px;">
            <input type="radio" name="mainType" value="${iconClass}" class="d-none" ${isChecked ? 'checked' : ''}>
            <i class="bi ${iconClass} fs-4 d-block"></i><small style="font-size: 0.7rem;">${label}</small>
        </label>
    `;
}

// ==========================================
// 📅 ฟังก์ชันคำนวณเดดไลน์กองกลาง (จบทริป + 2 วัน)
// ==========================================
window.updateFundDeadline = function() {
    let endDateStr = localStorage.getItem('currentTripEndDate');
    if (!endDateStr) return; // ถ้าไม่มีข้อมูลให้ข้ามไป

    // 1. แปลงข้อความเป็นวันที่ แล้วบวกเพิ่ม 2 วัน
    let deadlineDate = new Date(endDateStr);
    deadlineDate.setDate(deadlineDate.getDate() + 2); 

    // 2. แปลงเป็นเดือนภาษาไทยแบบย่อ
    const thaiMonths = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    let d = deadlineDate.getDate();
    let m = thaiMonths[deadlineDate.getMonth()];
    let y = (deadlineDate.getFullYear() + 543).toString().slice(-2); // เอาแค่ปี พ.ศ. 2 หลักท้าย (เช่น 69)

    // 3. หยอดกลับเข้าไปใน HTML
    let deadlineEl = document.getElementById('fund-due-date');
    if (deadlineEl) {
        deadlineEl.innerText = `${d} ${m} ${y}`;
    }
}

// =========================================================
// 🏦 ตั้งค่าเหรัญญิกประจำทริป & บัญชี/QR (Admin Only)
// =========================================================
window.openTreasurerSettingsModal = function() {
    const { currentUser, isAdmin } = getCurrentAuthContext();
    if (!isAdmin) return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะแอดมินเท่านั้นที่ตั้งค่าเหรัญญิกได้', 'warning');

    const s = tripFinanceSettings || {};
    const existingQr = getSafeHttpUrl(s.qrImageUrl);
    let pendingQrObj = null;

    const optionsHTML = `<option value="">-- ยังไม่ระบุเหรัญญิก --</option>` + membersData.filter(m => m.isActive).map(m => `
        <option value="${escapeHtml(m.name)}" ${m.name === s.treasurerName ? 'selected' : ''}>${escapeHtml(m.name)}</option>
    `).join('');

    Swal.fire({
        title: '🏦 ตั้งค่าเหรัญญิก & บัญชี/QR',
        html: `
            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">เหรัญญิกประจำทริป</label>
                <select id="tf-treasurer-name" class="form-select form-select-sm">${optionsHTML}</select>
                <small class="text-muted" style="font-size:0.68rem;">*ทำได้ทั้งเพิ่ม/แก้บิลหลัก, ตรวจสลิปทุกบิล, ติ๊กคนจ่าย, กดคืนเงิน และอนุมัติคำขอเบิก</small>
            </div>
            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">ชื่อธนาคาร</label>
                <input type="text" id="tf-bank-name" class="form-control form-control-sm" placeholder="เช่น กสิกรไทย, SCB, กรุงไทย" value="${escapeHtml(s.bankName || '')}">
            </div>
            <div class="row g-2 mb-2 text-start">
                <div class="col-6">
                    <label class="small fw-bold text-muted mb-1">เลขบัญชี</label>
                    <input type="text" id="tf-account-no" class="form-control form-control-sm" placeholder="xxx-x-xxxxx-x" value="${escapeHtml(s.accountNo || '')}">
                </div>
                <div class="col-6">
                    <label class="small fw-bold text-muted mb-1">ชื่อบัญชี</label>
                    <input type="text" id="tf-account-name" class="form-control form-control-sm" placeholder="นาย/นางสาว..." value="${escapeHtml(s.accountName || '')}">
                </div>
            </div>
            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">เบอร์มือถือ / เลขบัตรพร้อมเพย์ (สร้าง QR ตามยอดอัตโนมัติ)</label>
                <input type="text" id="tf-promptpay-id" class="form-control form-control-sm" placeholder="10 หรือ 13 หลัก (ใช้เมื่อไม่ได้อัปโหลดรูป QR)" value="${escapeHtml(s.promptPayId || '')}">
            </div>
            <div class="text-start bg-light p-2 rounded-3 border">
                <label class="small fw-bold text-muted mb-1"><i class="bi bi-qr-code-scan me-1"></i>อัปโหลดรูป QR จากแอปธนาคาร (ถ้ามีจะใช้รูปนี้ก่อน)</label>
                ${existingQr ? `
                    <div class="mb-2 d-flex justify-content-between align-items-center bg-white rounded-2 p-2 border">
                        <a href="${escapeHtml(existingQr)}" target="_blank" rel="noopener" class="small text-decoration-none">ดูรูป QR ปัจจุบัน</a>
                        <label class="small text-danger mb-0" style="cursor:pointer;">
                            <input type="checkbox" id="tf-remove-qr" class="form-check-input me-1">ลบรูปเดิม
                        </label>
                    </div>
                ` : ''}
                <input type="file" id="tf-qr-file" class="form-control form-control-sm" accept="image/jpeg,image/png,image/webp">
                <img id="tf-qr-preview" class="img-fluid rounded-2 border mt-2 d-none" style="max-height:140px;object-fit:contain;background:#fff;">
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'บันทึกการตั้งค่า',
        cancelButtonText: 'ยกเลิก',
        didOpen: () => {
            const fileInput = document.getElementById('tf-qr-file');
            const previewImg = document.getElementById('tf-qr-preview');
            fileInput.addEventListener('change', async function() {
                if (!this.files || !this.files[0]) { pendingQrObj = null; previewImg.classList.add('d-none'); return; }
                try {
                    pendingQrObj = await compressImageFileToBase64(this.files[0], 1000, 0.92);
                    previewImg.src = pendingQrObj.dataUrl;
                    previewImg.classList.remove('d-none');
                } catch (err) {
                    pendingQrObj = null;
                    this.value = '';
                    Swal.showValidationMessage(err.message);
                }
            });
        },
        preConfirm: () => {
            const removeQrEl = document.getElementById('tf-remove-qr');
            return {
                action: 'saveTripFinanceSettings',
                tripId: localStorage.getItem('currentTripId'),
                treasurerName: document.getElementById('tf-treasurer-name').value.trim(),
                bankName: document.getElementById('tf-bank-name').value.trim(),
                accountNo: document.getElementById('tf-account-no').value.trim(),
                accountName: document.getElementById('tf-account-name').value.trim(),
                promptPayId: document.getElementById('tf-promptpay-id').value.trim(),
                qrImage: pendingQrObj ? { base64: pendingQrObj.base64, mimeType: pendingQrObj.mimeType, fileName: pendingQrObj.fileName } : null,
                removeQr: !pendingQrObj && !!(removeQrEl && removeQrEl.checked),
                requestUserId: currentUser.userId || ''
            };
        }
    }).then(result => {
        if (result.isConfirmed) {
            Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            fetch(API_URL, { method: 'POST', body: JSON.stringify(result.value), redirect: 'follow' })
                .then(r => r.json())
                .then(res => {
                    if (res.status === 'success') {
                        Swal.fire('สำเร็จ!', 'บันทึกการตั้งค่าเหรัญญิกเรียบร้อย', 'success');
                        syncAppData(false);
                    } else {
                        Swal.fire('ไม่สำเร็จ', res.message || 'เกิดข้อผิดพลาด', 'error');
                    }
                })
                .catch(() => Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error'));
        }
    });
};

// =========================================================
// 📤 สมาชิกส่งคำขอบิลเบิกกองกลาง (บังคับแนบรูปใบเสร็จ)
// =========================================================
window.openExpenseRequestModal = function() {
    const { currentUser, myUserObj } = getCurrentAuthContext();
    if (!myUserObj.isActive) return Swal.fire('แจ้งเตือน', 'เฉพาะสมาชิกที่ร่วมทริปเท่านั้นที่ส่งคำขอเบิกได้', 'warning');

    let pendingReceiptObj = null;
    const membersHTML = membersData.filter(m => m.isActive).map(m => `
        <label class="btn btn-sm btn-primary shadow-sm m-1 rounded-pill" style="cursor:pointer;">
            <input type="checkbox" class="d-none req-member-checkbox" value="${escapeHtml(m.name)}" checked>
            <i class="bi bi-person"></i> ${escapeHtml(m.name)}
        </label>
    `).join('');

    Swal.fire({
        title: '📤 ส่งคำขอบิลเบิกกองกลาง',
        html: `
            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">ประเภท / ไอคอน</label>
                <div class="d-flex flex-wrap gap-2 justify-content-center">
                    ${renderIconRadio('bi-shop', 'อาหาร', 'bi-shop')}
                    ${renderIconRadio('bi-cart3', 'ซื้อของ', '')}
                    ${renderIconRadio('bi-cup-straw', 'เครื่องดื่ม', '')}
                    ${renderIconRadio('bi-ticket-perforated-fill', 'กิจกรรม', '')}
                    ${renderIconRadio('bi-house', 'ที่พัก', '')}
                    ${renderIconRadio('bi-file-check', 'อื่นๆ', '')}
                </div>
            </div>
            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">ชื่อรายการ</label>
                <input type="text" id="req-bill-name" class="form-control fw-bold" placeholder="เช่น ซื้อน้ำแข็ง+ถ่าน, ค่าหมูเพิ่ม">
            </div>
            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">ยอดเงินที่จ่ายไป (บาท)</label>
                <input type="number" id="req-bill-amount" class="form-control form-control-lg text-center fw-bold text-success" placeholder="0">
            </div>
            <div class="text-start mb-2 bg-light p-2 rounded-3 border">
                <label class="small fw-bold text-muted mb-1">วิธีรับเงินคืนที่ต้องการ</label>
                <div class="d-flex flex-column gap-1 small">
                    <label class="bg-white border rounded-2 p-2" style="cursor:pointer;">
                        <input type="radio" name="reqReimburseMode" value="offset" class="form-check-input me-2" checked>
                        <b>หักกลบกับยอดกองกลางส่วนตัวอัตโนมัติ</b>
                    </label>
                    <label class="bg-white border rounded-2 p-2" style="cursor:pointer;">
                        <input type="radio" name="reqReimburseMode" value="reimburse" class="form-check-input me-2">
                        <b>ขอเบิกเงินคืนเต็มจำนวนแยกต่างหาก</b>
                    </label>
                </div>
            </div>
            <div class="text-start mb-2 bg-light p-2 rounded-3 border">
                <label class="small fw-bold text-muted mb-1"><i class="bi bi-people-fill"></i> คนที่ร่วมหารรายการนี้</label><br>
                <div class="d-flex flex-wrap">${membersHTML}</div>
            </div>
            <div class="text-start bg-light p-2 rounded-3 border">
                <label class="small fw-bold text-danger mb-1"><i class="bi bi-file-earmark-image"></i> แนบรูปใบเสร็จ (บังคับ)*</label>
                <input type="file" id="req-receipt-file" class="form-control form-control-sm" accept="image/jpeg,image/png,image/webp">
                <img id="req-receipt-preview" class="img-fluid rounded-2 border mt-2 d-none" style="max-height:140px;object-fit:contain;background:#fff;">
            </div>
            <div class="text-start mt-2">
                <label class="small fw-bold text-muted mb-1">หมายเหตุถึงแอดมิน/เหรัญญิก (ถ้ามี)</label>
                <input type="text" id="req-note" class="form-control form-control-sm" placeholder="เช่น ซื้อที่แม็คโครช่วงเช้า">
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: 'ส่งคำขอเบิก',
        cancelButtonText: 'ยกเลิก',
        didOpen: () => {
            const typeBtns = document.querySelectorAll('.main-type-btn');
            document.querySelectorAll('input[name="mainType"]').forEach(radio => {
                radio.addEventListener('change', function() {
                    typeBtns.forEach(btn => {
                        btn.classList.replace('btn-primary', 'btn-outline-secondary');
                        btn.classList.remove('text-white', 'shadow-sm');
                    });
                    this.parentElement.classList.replace('btn-outline-secondary', 'btn-primary');
                    this.parentElement.classList.add('text-white', 'shadow-sm');
                });
            });
            document.querySelectorAll('.req-member-checkbox').forEach(chk => {
                chk.addEventListener('change', function() {
                    if (this.checked) this.parentElement.classList.replace('btn-outline-primary', 'btn-primary');
                    else this.parentElement.classList.replace('btn-primary', 'btn-outline-primary');
                });
            });
            const fileInput = document.getElementById('req-receipt-file');
            const previewImg = document.getElementById('req-receipt-preview');
            fileInput.addEventListener('change', async function() {
                if (!this.files || !this.files[0]) { pendingReceiptObj = null; previewImg.classList.add('d-none'); return; }
                try {
                    pendingReceiptObj = await compressImageFileToBase64(this.files[0], 1280, 0.78);
                    previewImg.src = pendingReceiptObj.dataUrl;
                    previewImg.classList.remove('d-none');
                } catch (err) {
                    pendingReceiptObj = null;
                    this.value = '';
                    Swal.showValidationMessage(err.message);
                }
            });
        },
        preConfirm: () => {
            const name = document.getElementById('req-bill-name').value.trim();
            const amount = parseFloat(document.getElementById('req-bill-amount').value);
            const iconRadio = document.querySelector('input[name="mainType"]:checked');
            const mode = document.querySelector('input[name="reqReimburseMode"]:checked').value;
            const selected = Array.from(document.querySelectorAll('.req-member-checkbox:checked')).map(c => c.value);
            const note = document.getElementById('req-note').value.trim();

            if (!name) { Swal.showValidationMessage('กรุณากรอกชื่อรายการ'); return false; }
            if (!amount || amount <= 0) { Swal.showValidationMessage('กรุณาใส่ยอดเงินที่มากกว่า 0'); return false; }
            if (selected.length === 0) { Swal.showValidationMessage('ต้องเลือกคนหารอย่างน้อย 1 คน'); return false; }
            if (!pendingReceiptObj) { Swal.showValidationMessage('กรุณาแนบรูปใบเสร็จก่อนส่งคำขอเบิกครับ'); return false; }

            const excluded = membersData.filter(m => !selected.includes(m.name)).map(m => m.name);
            return {
                action: 'submitExpenseRequest',
                tripId: localStorage.getItem('currentTripId'),
                billName: name,
                amount: amount,
                icon: iconRadio ? iconRadio.value : 'bi-receipt',
                excluded: excluded,
                reimburseMode: mode,
                note: note,
                receiptImage: {
                    base64: pendingReceiptObj.base64,
                    mimeType: pendingReceiptObj.mimeType,
                    fileName: pendingReceiptObj.fileName
                },
                requestUserId: currentUser.userId || ''
            };
        }
    }).then(result => {
        if (result.isConfirmed) {
            Swal.fire({ title: 'กำลังส่งคำขอเบิกและอัปโหลดใบเสร็จ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            fetch(API_URL, { method: 'POST', body: JSON.stringify(result.value), redirect: 'follow' })
                .then(r => r.json())
                .then(res => {
                    if (res.status === 'success') {
                        Swal.fire('ส่งคำขอเรียบร้อย!', 'รอแอดมินหรือเหรัญญิกตรวจสอบและอนุมัติครับ', 'success');
                        syncAppData(false);
                    } else {
                        Swal.fire('ไม่สำเร็จ', res.message || 'เกิดข้อผิดพลาด', 'error');
                    }
                })
                .catch(() => Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error'));
        }
    });
};

// สมาชิกดูคำขอบิลเบิกของตัวเอง (ยกเลิกคำขอที่รออนุมัติได้)
window.openMyExpenseRequestsModal = function() {
    const { userName } = getCurrentAuthContext();
    const myReqs = expenseRequestsData.filter(r => r.requesterName === userName)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

    const listHTML = myReqs.length === 0
        ? `<div class="text-muted small py-3 text-center">ยังไม่มีคำขอเบิกของคุณ</div>`
        : myReqs.map(r => {
            const stCls = r.status === 'อนุมัติแล้ว' ? 'bg-success-subtle text-success'
                : (r.status === 'ปฏิเสธ' ? 'bg-danger-subtle text-danger' : 'bg-warning-subtle text-warning-emphasis');
            return `
                <div class="border rounded-3 p-2 mb-2 text-start small bg-white">
                    <div class="d-flex justify-content-between align-items-center">
                        <b>${escapeHtml(r.billName)}</b>
                        <span class="badge ${stCls} rounded-pill">${escapeHtml(r.status)}</span>
                    </div>
                    <div class="text-muted" style="font-size:0.72rem;">฿${Number(r.amount).toLocaleString()} • ${r.reimburseMode === 'offset' ? 'หักกลบยอด' : 'คืนเงินเต็มจำนวน'}</div>
                    ${r.note ? `<div class="text-secondary mt-1" style="font-size:0.7rem;">หมายเหตุ: ${escapeHtml(r.note)}</div>` : ''}
                    <div class="d-flex gap-2 mt-2">
                        ${getSafeHttpUrl(r.receiptUrl) ? `<button type="button" class="btn btn-sm btn-outline-secondary rounded-pill py-0 px-2" style="font-size:0.7rem;" data-url="${escapeHtml(r.receiptUrl)}" onclick="openReceiptPreview(this.dataset.url)">ดูใบเสร็จ</button>` : ''}
                        ${r.status === 'รออนุมัติ' ? `<button type="button" class="btn btn-sm btn-outline-danger rounded-pill py-0 px-2" style="font-size:0.7rem;" onclick="deleteExpenseRequest(${r.requestId})">ยกเลิกคำขอ</button>` : ''}
                    </div>
                </div>
            `;
        }).join('');

    Swal.fire({ title: 'คำขอบิลเบิกของฉัน', html: `<div style="max-height:55vh;overflow-y:auto;">${listHTML}</div>`, confirmButtonText: 'ปิด' });
};

window.deleteExpenseRequest = function(requestId) {
    const { currentUser } = getCurrentAuthContext();
    Swal.fire({
        title: 'ยกเลิกคำขอบิลเบิกนี้?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#dc3545',
        confirmButtonText: 'ยกเลิกคำขอ',
        cancelButtonText: 'กลับ'
    }).then(r => {
        if (!r.isConfirmed) return;
        Swal.fire({ title: 'กำลังยกเลิก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'deleteExpenseRequest',
                tripId: localStorage.getItem('currentTripId'),
                requestId: Number(requestId),
                requestUserId: currentUser.userId || ''
            }),
            redirect: 'follow'
        })
            .then(res => res.json())
            .then(data => {
                if (data.status === 'success') {
                    Swal.fire('เรียบร้อย', 'ยกเลิกคำขอแล้ว', 'success');
                    syncAppData(false);
                } else Swal.fire('ไม่สำเร็จ', data.message || 'เกิดข้อผิดพลาด', 'error');
            })
            .catch(() => Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error'));
    });
};

// =========================================================
// 📥 คิวอนุมัติคำขอบิลเบิก (Admin & เหรัญญิก)
// =========================================================
window.__reqReviewFilter = 'pending';

window.openExpenseRequestReviewModal = function(filterKey = null) {
    const { isFinanceManager } = getCurrentAuthContext();
    if (!isFinanceManager) return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะแอดมินหรือเหรัญญิกเท่านั้น', 'warning');

    if (filterKey) window.__reqReviewFilter = filterKey;
    const fk = window.__reqReviewFilter;

    const counts = {
        pending: expenseRequestsData.filter(r => r.status === 'รออนุมัติ').length,
        approved: expenseRequestsData.filter(r => r.status === 'อนุมัติแล้ว').length,
        rejected: expenseRequestsData.filter(r => r.status === 'ปฏิเสธ').length
    };
    const statusMap = { pending: 'รออนุมัติ', approved: 'อนุมัติแล้ว', rejected: 'ปฏิเสธ' };
    const filtered = expenseRequestsData.filter(r => r.status === statusMap[fk])
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

    const tabBtn = (k, label, activeCls) => `
        <button type="button" class="btn btn-sm flex-fill rounded-pill ${fk === k ? activeCls : 'btn-outline-secondary'}"
            onclick="openExpenseRequestReviewModal('${k}')">${label} (${counts[k]})</button>
    `;

    const listHTML = filtered.length === 0
        ? `<div class="text-muted small py-4 text-center">ไม่มีคำขอในหมวดนี้</div>`
        : filtered.map(r => {
            const safeUrl = getSafeHttpUrl(r.receiptUrl);
            const thumbUrl = getDrivePreviewUrl(safeUrl);
            const sharingNames = membersData.filter(m => !r.excluded.includes(m.name)).map(m => m.name);
            return `
                <div class="border rounded-3 p-2 mb-2 bg-white text-start shadow-sm small">
                    <div class="d-flex justify-content-between align-items-start mb-1 gap-2">
                        <div>
                            <div class="fw-bold text-dark"><i class="bi ${escapeHtml(r.icon)} me-1 text-muted"></i>${escapeHtml(r.billName)}</div>
                            <div class="text-muted" style="font-size:0.68rem;">ผู้ขอ: <b>${escapeHtml(r.requesterName)}</b> • ${escapeHtml(r.createdAt)}</div>
                        </div>
                        <span class="fw-bold text-success fs-6 flex-shrink-0">฿${Number(r.amount).toLocaleString()}</span>
                    </div>
                    ${thumbUrl ? `<img src="${escapeHtml(thumbUrl)}" class="img-fluid rounded-2 border mb-2 w-100" style="max-height:140px;object-fit:contain;background:#f8f9fa;" onerror="this.classList.add('d-none')">` : ''}
                    <div class="bg-light rounded-2 p-2 mb-2" style="font-size:0.72rem;">
                        <div><b>โหมดคืนเงิน:</b> ${r.reimburseMode === 'offset' ? 'หักกลบยอดอัตโนมัติ' : 'คืนเงินเต็มจำนวน'}</div>
                        <div><b>คนหาร (${sharingNames.length} คน):</b> ${escapeHtml(sharingNames.join(', '))}</div>
                        ${r.note ? `<div><b>หมายเหตุ:</b> ${escapeHtml(r.note)}</div>` : ''}
                        ${r.reviewedBy ? `<div class="text-muted mt-1">ตรวจโดย ${escapeHtml(r.reviewedBy)} (${escapeHtml(r.reviewedAt)})</div>` : ''}
                    </div>
                    <div class="d-flex flex-wrap gap-1">
                        ${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline-primary rounded-pill py-0 px-2" style="font-size:0.72rem;"><i class="bi bi-box-arrow-up-right me-1"></i>ดูใบเสร็จ</a>` : ''}
                        ${r.status === 'รออนุมัติ' ? `
                            <button type="button" class="btn btn-sm btn-success rounded-pill px-3 ms-auto" onclick="openApproveExpenseRequestEditor(${r.requestId})">ตรวจสอบ/อนุมัติ</button>
                            <button type="button" class="btn btn-sm btn-outline-danger rounded-pill px-2" onclick="rejectExpenseRequest(${r.requestId})">ปฏิเสธ</button>
                        ` : ''}
                    </div>
                </div>
            `;
        }).join('');

    Swal.fire({
        title: '📥 คิวคำขอบิลเบิกกองกลาง',
        html: `
            <div class="d-flex gap-1 mb-3">
                ${tabBtn('pending', 'รออนุมัติ', 'btn-primary')}
                ${tabBtn('approved', 'อนุมัติแล้ว', 'btn-success')}
                ${tabBtn('rejected', 'ปฏิเสธ', 'btn-danger')}
            </div>
            <div style="max-height:55vh;overflow-y:auto;">${listHTML}</div>
        `,
        showConfirmButton: false,
        showCloseButton: true,
        width: '500px'
    });
};

// ปรับยอด / คนหาร / โหมด offset <-> reimburse ก่อนกดอนุมัติ
window.openApproveExpenseRequestEditor = function(requestId) {
    const { currentUser, isFinanceManager } = getCurrentAuthContext();
    if (!isFinanceManager) return;

    const req = expenseRequestsData.find(r => Number(r.requestId) === Number(requestId));
    if (!req) return Swal.fire('ไม่พบข้อมูล', 'ไม่พบคำขอเบิกนี้', 'error');

    const membersHTML = membersData.map(m => {
        const isChecked = !req.excluded.includes(m.name);
        const btnClass = isChecked ? 'btn-primary shadow-sm' : 'btn-outline-primary';
        return `
            <label class="btn btn-sm ${btnClass} m-1 rounded-pill" style="cursor:pointer;">
                <input type="checkbox" class="d-none app-req-member-checkbox" value="${escapeHtml(m.name)}" ${isChecked ? 'checked' : ''}>
                <i class="bi bi-person"></i> ${escapeHtml(m.name)}
            </label>
        `;
    }).join('');

    Swal.fire({
        title: `อนุมัติคำขอ #${req.requestId}`,
        html: `
            <div class="small text-muted mb-2">ผู้ขอเบิก (คนสำรองจ่าย): <b class="text-primary">${escapeHtml(req.requesterName)}</b></div>
            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">ชื่อบิล</label>
                <input type="text" id="app-req-name" class="form-control form-control-sm fw-bold" value="${escapeHtml(req.billName)}">
            </div>
            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">ยอดเงินอนุมัติจริง (บาท)</label>
                <input type="number" id="app-req-amount" class="form-control form-control-lg text-center fw-bold text-success" value="${req.amount}">
            </div>
            <div class="text-start mb-2 bg-light p-2 rounded-3 border small">
                <label class="small fw-bold text-muted mb-1">โหมดคืนเงิน (สลับได้ก่อนอนุมัติ)</label>
                <label class="d-block bg-white border rounded-2 p-2 mb-1" style="cursor:pointer;">
                    <input type="radio" name="appReqMode" value="offset" class="form-check-input me-2" ${req.reimburseMode === 'offset' ? 'checked' : ''}>
                    <b>หักกลบกับยอดกองกลางส่วนตัวอัตโนมัติ</b>
                </label>
                <label class="d-block bg-white border rounded-2 p-2" style="cursor:pointer;">
                    <input type="radio" name="appReqMode" value="reimburse" class="form-check-input me-2" ${req.reimburseMode === 'reimburse' ? 'checked' : ''}>
                    <b>แยกคืนเงินเต็มจำนวน (พร้อมปุ่มติ๊กคืนเงินแล้ว)</b>
                </label>
            </div>
            <div class="text-start mb-2 bg-light p-2 rounded-3 border">
                <label class="small fw-bold text-muted mb-1">คนร่วมหาร</label><br>
                <div class="d-flex flex-wrap">${membersHTML}</div>
            </div>
            <div class="text-start">
                <label class="small fw-bold text-muted mb-1">หมายเหตุ (ถ้ามี)</label>
                <input type="text" id="app-req-note" class="form-control form-control-sm" value="${escapeHtml(req.note || '')}">
            </div>
        `,
        showCancelButton: true,
        confirmButtonColor: '#198754',
        confirmButtonText: 'ยืนยันอนุมัติ & สร้างบิลจริง',
        cancelButtonText: 'ย้อนกลับ',
        didOpen: () => {
            document.querySelectorAll('.app-req-member-checkbox').forEach(chk => {
                chk.addEventListener('change', function() {
                    if (this.checked) this.parentElement.classList.replace('btn-outline-primary', 'btn-primary');
                    else this.parentElement.classList.replace('btn-primary', 'btn-outline-primary');
                });
            });
        },
        preConfirm: () => {
            const billName = document.getElementById('app-req-name').value.trim();
            const amount = parseFloat(document.getElementById('app-req-amount').value);
            const reimburseMode = document.querySelector('input[name="appReqMode"]:checked').value;
            const selected = Array.from(document.querySelectorAll('.app-req-member-checkbox:checked')).map(c => c.value);
            const note = document.getElementById('app-req-note').value.trim();

            if (!billName) { Swal.showValidationMessage('กรุณากรอกชื่อบิล'); return false; }
            if (!amount || amount <= 0) { Swal.showValidationMessage('ยอดเงินต้องมากกว่า 0'); return false; }
            if (selected.length === 0) { Swal.showValidationMessage('ต้องมีคนหารอย่างน้อย 1 คน'); return false; }

            return {
                action: 'reviewExpenseRequest',
                tripId: localStorage.getItem('currentTripId'),
                requestId: req.requestId,
                decision: 'approve',
                billName: billName,
                amount: amount,
                icon: req.icon,
                reimburseMode: reimburseMode,
                excluded: membersData.filter(m => !selected.includes(m.name)).map(m => m.name),
                note: note,
                requestUserId: currentUser.userId || ''
            };
        }
    }).then(result => {
        if (!result.isConfirmed) return openExpenseRequestReviewModal('pending');
        Swal.fire({ title: 'กำลังอนุมัติและสร้างบิล...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        fetch(API_URL, { method: 'POST', body: JSON.stringify(result.value), redirect: 'follow' })
            .then(r => r.json())
            .then(res => {
                if (res.status === 'success') {
                    Swal.fire('อนุมัติเรียบร้อย!', 'สร้างบิลกองกลางหลักและแนบใบเสร็จให้อัตโนมัติแล้ว', 'success');
                    syncAppData(false);
                } else {
                    Swal.fire('ไม่สำเร็จ', res.message || 'เกิดข้อผิดพลาด', 'error');
                }
            })
            .catch(() => Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error'));
    });
};

window.rejectExpenseRequest = function(requestId) {
    const { currentUser } = getCurrentAuthContext();
    Swal.fire({
        title: 'ปฏิเสธคำขอบิลเบิกนี้?',
        input: 'text',
        inputLabel: 'เหตุผลที่ปฏิเสธ (ถ้ามี)',
        inputPlaceholder: 'เช่น รูปใบเสร็จไม่ชัด / ยอดไม่ตรง',
        showCancelButton: true,
        confirmButtonColor: '#dc3545',
        confirmButtonText: 'ยืนยันปฏิเสธ',
        cancelButtonText: 'ย้อนกลับ'
    }).then(result => {
        if (!result.isConfirmed) return openExpenseRequestReviewModal('pending');
        Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'reviewExpenseRequest',
                tripId: localStorage.getItem('currentTripId'),
                requestId: Number(requestId),
                decision: 'reject',
                note: (result.value || '').trim(),
                requestUserId: currentUser.userId || ''
            }),
            redirect: 'follow'
        })
            .then(r => r.json())
            .then(res => {
                if (res.status === 'success') {
                    Swal.fire('เรียบร้อย', 'ปฏิเสธคำขอเบิกแล้ว', 'success');
                    syncAppData(false);
                } else Swal.fire('ไม่สำเร็จ', res.message || 'เกิดข้อผิดพลาด', 'error');
            })
            .catch(() => Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error'));
    });
};

// =========================================================
// 🛡️ บันทึกคืนเงินประกันแบบเก็บประวัติ (Phase 2B - แบบ B)
// =========================================================
window.openDepositRefundModal = function(billId) {
    const { currentUser, userName, isFinanceManager } = getCurrentAuthContext();
    const expObj = expensesData.find(e => Number(e.id) === Number(billId));
    if (!expObj || expObj.icon !== 'bi-shield-check') {
        return Swal.fire('แจ้งเตือน', 'ไม่พบบิลเงินประกันนี้', 'error');
    }

    const meta = getMainBillMeta(billId);
    const isBillPayer = meta.reimburseMode !== 'fund' && meta.payerName !== '' && meta.payerName === userName;
    if (!isFinanceManager && !isBillPayer) {
        return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะแอดมิน เหรัญญิก หรือคนสำรองจ่ายของบิลนี้เท่านั้น', 'warning');
    }

    const maxDeposit = Math.max(0, Math.round(Number(expObj.totalAmount) || 0));

    Swal.fire({
        title: '🛡️ บันทึกคืนเงินประกัน',
        html: `
            <div class="text-start bg-light p-2 rounded-3 border mb-2 small">
                <div><b>รายการ:</b> ${escapeHtml(expObj.name)}</div>
                <div><b>ยอดมัดจำเดิม:</b> <span class="fw-bold text-dark">฿${maxDeposit.toLocaleString()}</span></div>
                <div class="text-muted mt-1" style="font-size:0.68rem;">*ส่วนแบ่งสมาชิกยังคงคิดจากยอดมัดจำเดิม ยอดที่ได้คืนจะถูกบวกกลับเข้าช่อง "คงเหลือในมือ" ของกระเป๋าเงินกองกลาง</div>
            </div>
            <div class="text-start mb-2">
                <label class="small fw-bold text-muted mb-1">ยอดที่ได้คืนจริง (จำนวนเต็มบาท)</label>
                <input type="number" step="1" min="0" max="${maxDeposit}" id="dep-refund-amount" class="form-control form-control-lg text-center fw-bold text-success" value="${meta.depositRefunded}">
                <div class="d-flex gap-2 mt-1">
                    <button type="button" class="btn btn-sm btn-outline-success flex-fill rounded-pill py-0" id="btn-dep-full">คืนเต็มจำนวน (฿${maxDeposit.toLocaleString()})</button>
                    <button type="button" class="btn btn-sm btn-outline-danger flex-fill rounded-pill py-0" id="btn-dep-zero">ไม่ได้คืน (฿0)</button>
                </div>
                <div id="dep-deduct-preview" class="small text-muted mt-1 text-center"></div>
            </div>
            <div class="text-start">
                <label class="small fw-bold text-muted mb-1">หมายเหตุ / รายการหักค่าปรับ (ถ้ามี)</label>
                <input type="text" id="dep-refund-note" class="form-control form-control-sm" placeholder="เช่น คืนครบแล้ว / หักแก้วแตก 100 บาท" value="${escapeHtml(meta.depositNote || '')}">
            </div>
        `,
        showCancelButton: true,
        confirmButtonColor: '#198754',
        confirmButtonText: 'บันทึกยอดคืน',
        cancelButtonText: 'ยกเลิก',
        didOpen: () => {
            const amtEl = document.getElementById('dep-refund-amount');
            const previewEl = document.getElementById('dep-deduct-preview');
            const updateDeduct = () => {
                const v = Math.round(Number(amtEl.value) || 0);
                const diff = maxDeposit - v;
                if (v < 0 || v > maxDeposit) {
                    previewEl.innerHTML = `<span class="text-danger">กรุณาระบุระหว่าง 0 ถึง ${maxDeposit.toLocaleString()} บาท</span>`;
                } else {
                    previewEl.innerHTML = `หักค่าปรับ / ไม่ได้คืนสุทธิ: <b class="${diff > 0 ? 'text-danger' : 'text-success'}">฿${diff.toLocaleString()}</b>`;
                }
            };
            amtEl.addEventListener('input', updateDeduct);
            document.getElementById('btn-dep-full').addEventListener('click', () => { amtEl.value = maxDeposit; updateDeduct(); });
            document.getElementById('btn-dep-zero').addEventListener('click', () => { amtEl.value = 0; updateDeduct(); });
            updateDeduct();
        },
        preConfirm: () => {
            const refunded = parseFloat(document.getElementById('dep-refund-amount').value);
            const note = document.getElementById('dep-refund-note').value.trim();
            if (isNaN(refunded) || refunded < 0 || !Number.isInteger(refunded)) {
                Swal.showValidationMessage('ยอดคืนเงินประกันต้องเป็นจำนวนเต็มบาทที่ไม่ติดลบครับ'); return false;
            }
            if (refunded > maxDeposit) {
                Swal.showValidationMessage(`ยอดคืนต้องไม่เกินยอดมัดจำเดิม (฿${maxDeposit.toLocaleString()})`); return false;
            }
            return {
                action: 'saveDepositRefund',
                tripId: localStorage.getItem('currentTripId'),
                billId: Number(billId),
                depositRefunded: refunded,
                depositNote: note,
                requestUserId: currentUser.userId || ''
            };
        }
    }).then(result => {
        if (!result.isConfirmed) return;
        Swal.fire({ title: 'กำลังบันทึกยอดคืนประกัน...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        fetch(API_URL, { method: 'POST', body: JSON.stringify(result.value), redirect: 'follow' })
            .then(r => r.json())
            .then(res => {
                if (res.status === 'success') {
                    Swal.fire('สำเร็จ!', 'อัปเดตประวัติคืนเงินประกันและยอดคงเหลือในกองกลางเรียบร้อย', 'success');
                    syncAppData(false);
                } else {
                    Swal.fire('ไม่สำเร็จ', res.message || 'เกิดข้อผิดพลาด', 'error');
                }
            })
            .catch(() => Swal.fire('Error', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'error'));
    });
};