// REPLACE WITH YOUR GOOGLE DRIVE FOLDER ID
const DRIVE_FOLDER_ID = '1A2B3C4D5E6F7G8H9I0J';

// Helper: Ensures Google Sheet Date objects or strings always format cleanly as YYYY-MM-DD
function formatSheetDate(val) {
  if (!val) return '';
  const tz = Session.getScriptTimeZone() || 'GMT+6';
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  const s = String(val).trim().replace(/^'/, '');
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.substring(0, 10);
  }
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, tz, 'yyyy-MM-dd');
  }
  return s;
}

// Helper: Case-insensitive flexible sheet lookup
function findSheetByNames(ss, candidates) {
  const sheets = ss.getSheets();
  for (let i = 0; i < candidates.length; i++) {
    const target = candidates[i].toLowerCase();
    for (let j = 0; j < sheets.length; j++) {
      const name = sheets[j].getName().trim().toLowerCase();
      if (name === target || name.indexOf(target) !== -1) {
        return sheets[j];
      }
    }
  }
  return null;
}

// 1. RECEIVES SURVEYS & GPS PINGS FROM THE APP
function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const now = new Date();
    const dateStr = Utilities.formatDate(now, 'GMT+6', 'yyyy-MM-dd');
    const timeStr = Utilities.formatDate(now, 'GMT+6', 'hh:mm:ss a');

    if (payload.action === 'log_gps') {
      const routeSheet = ss.getSheetByName('Route_Logs');
      routeSheet.appendRow([
        'LOG-' + now.getTime(),
        payload.internId,
        "'" + dateStr,
        timeStr,
        payload.lat,
        payload.lng
      ]);
      return ContentService.createTextOutput(JSON.stringify({ status: 'ok' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (payload.action === 'save_catalog') {
      let catSheet = findSheetByNames(ss, [
        'catalog',
        'company & brand',
        'company and brand',
        'brand',
        'companies'
      ]);
      if (!catSheet) {
        catSheet = ss.insertSheet('Catalog');
      }
      catSheet.clearContents();
      const catalogRows = [['Category', 'Company_Name', 'Brand_Name']];
      const catalogObj = payload.catalog || {};
      ['toothpaste', 'toothbrush', 'mouthwash'].forEach(function (catKey) {
        const compMap = catalogObj[catKey] || {};
        Object.keys(compMap).forEach(function (compName) {
          const brands = compMap[compName] || [];
          if (brands.length === 0) {
            catalogRows.push([catKey, compName, '']);
          } else {
            brands.forEach(function (bName) {
              catalogRows.push([catKey, compName, bName]);
            });
          }
        });
      });
      catSheet.getRange(1, 1, catalogRows.length, 3).setValues(catalogRows);

      let skuSheet = findSheetByNames(ss, [
        'sku_ranges',
        'sku size range',
        'sku range',
        'sku'
      ]);
      if (!skuSheet) {
        skuSheet = ss.insertSheet('SKU_Ranges');
      }
      skuSheet.clearContents();
      const skuRows = [['SKU_Size_Range']];
      (payload.skuRanges || []).forEach(function (r) {
        if (String(r || '').trim()) {
          skuRows.push([String(r).trim()]);
        }
      });
      skuSheet.getRange(1, 1, skuRows.length, 1).setValues(skuRows);

      return ContentService.createTextOutput(
        JSON.stringify({
          status: 'success',
          catalogSheetName: catSheet.getName(),
          skuSheetName: skuSheet.getName()
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Default action: submit_survey
    const outlet = payload.outlet || {};
    const products = payload.products || {};
    const outletId = 'OUT-' + now.getTime();
    let photoUrl = '';

    if (outlet.photoDataUrl && DRIVE_FOLDER_ID && DRIVE_FOLDER_ID !== '1A2B3C4D5E6F7G8H9I0J') {
      try {
        const parts = String(outlet.photoDataUrl).split(',');
        const base64Data = parts.length > 1 ? parts[1] : parts[0];
        const mimeMatch = parts[0].match(/data:(.*?);base64/);
        const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
        const decoded = Utilities.base64Decode(base64Data);
        const blob = Utilities.newBlob(
          decoded,
          mimeType,
          outletId + '_' + (payload.internId || 'intern') + '.jpg'
        );
        const folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
        const file = folder.createFile(blob);
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        photoUrl = file.getUrl();
      } catch (photoErr) {
        photoUrl = '';
      }
    }

    const outletsSheet = ss.getSheetByName('Outlets');
    // Ensure Location_Name, Town, and Channel headers exist in L1:N1
    if (outletsSheet.getLastRow() >= 1) {
      const extraHeaders = outletsSheet.getRange(1, 12, 1, 3).getValues()[0];
      if (!extraHeaders[0]) outletsSheet.getRange(1, 12).setValue('Location_Name');
      if (!extraHeaders[1]) outletsSheet.getRange(1, 13).setValue('Town');
      if (!extraHeaders[2]) outletsSheet.getRange(1, 14).setValue('Channel');
    }
    outletsSheet.appendRow([
      outletId,
      payload.internId,
      outlet.name,
      outlet.type,
      outlet.mobile || '',
      outlet.address || '',
      outlet.lat || '',
      outlet.lng || '',
      "'" + dateStr,
      timeStr,
      photoUrl,
      outlet.locationName || '',
      outlet.town || '',
      outlet.channel || ''
    ]);

    if (outlet.lat && outlet.lng) {
      const routeSheet = ss.getSheetByName('Route_Logs');
      routeSheet.appendRow([
        'LOG-' + now.getTime(),
        payload.internId,
        "'" + dateStr,
        timeStr,
        outlet.lat,
        outlet.lng
      ]);
    }

    const productsSheet = ss.getSheetByName('Products');
    ['toothpaste', 'toothbrush', 'mouthwash'].forEach(cat => {
      const items = products[cat] || [];
      items.forEach(item => {
        if (item.company) {
          productsSheet.appendRow([
            'PRD-' + Math.floor(Math.random() * 10000000),
            outletId,
            cat,
            item.company,
            (item.brands || []).join(', '),
            (item.skus || []).join(', '),
            item.totalQty || 0
          ]);
        }
      });
    });

    return ContentService.createTextOutput(
      JSON.stringify({ status: 'success', outletId: outletId, date: dateStr, time: timeStr })
    ).setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ status: 'error', message: err.toString() })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

// 2. HANDLES LOGIN VERIFICATION, ADMIN DASHBOARD, COVERAGE & ROUTE MAP
function doGet(e) {
  const type = e.parameter.type || 'route';
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  if (type === 'login') {
    const username = String(e.parameter.username || '').trim().toLowerCase();
    const password = String(e.parameter.password || '').trim();
    const usersSheet = ss.getSheetByName('Users');
    const data = usersSheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      const rowUser = String(data[i][0] || '').trim().toLowerCase();
      const rowFullName = String(data[i][1] || '').trim();
      const rowType = String(data[i][2] || 'intern').trim().toLowerCase();
      const rowPass = String(data[i][3] || '').trim();
      const rowStatus = String(data[i][4] || 'Active').trim().toLowerCase();

      if (rowUser === username && rowPass === password) {
        if (rowStatus !== 'active') {
          return ContentService.createTextOutput(
            JSON.stringify({ valid: false, message: 'This account is inactive. Contact Admin.' })
          ).setMimeType(ContentService.MimeType.JSON);
        }
        return ContentService.createTextOutput(
          JSON.stringify({
            valid: true,
            username: String(data[i][0]).trim(),
            fullName: rowFullName,
            userType: rowType
          })
        ).setMimeType(ContentService.MimeType.JSON);
      }
    }

    return ContentService.createTextOutput(
      JSON.stringify({ valid: false, message: 'Invalid username or password.' })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  if (type === 'catalog') {
    const catalog = { toothpaste: {}, toothbrush: {}, mouthwash: {} };
    let hasSheetCatalog = false;
    let catalogSheetName = '';

    // Automatically finds your Company & Brand tab regardless of exact name
    const catSheet = findSheetByNames(ss, [
      'catalog',
      'company & brand',
      'company and brand',
      'brand',
      'companies'
    ]);

    if (catSheet) {
      catalogSheetName = catSheet.getName();
      const catData = catSheet.getDataRange().getValues();
      if (catData.length > 1) {
        const headers = catData[0].map(h => String(h || '').trim().toLowerCase());
        const catCol = headers.findIndex(h => h.indexOf('category') !== -1 || h.indexOf('type') !== -1);
        const compCol = headers.findIndex(h => h.indexOf('company') !== -1);
        const brandCol = headers.findIndex(h => h.indexOf('brand') !== -1);

        const tpCol = headers.findIndex(h => h.indexOf('toothpaste') !== -1);
        const tbCol = headers.findIndex(h => h.indexOf('toothbrush') !== -1);
        const mwCol = headers.findIndex(h => h.indexOf('mouthwash') !== -1);

        const addBrand = (catKey, company, brandText) => {
          if (!company || !catalog[catKey]) return;
          if (!catalog[catKey][company]) catalog[catKey][company] = [];
          String(brandText || '')
            .split(/[,;\n]+/)
            .map(b => b.trim())
            .filter(Boolean)
            .forEach(b => {
              if (catalog[catKey][company].indexOf(b) === -1) {
                catalog[catKey][company].push(b);
              }
            });
          hasSheetCatalog = true;
        };

        for (let i = 1; i < catData.length; i++) {
          const row = catData[i];
          if (tpCol !== -1 || tbCol !== -1 || mwCol !== -1) {
            const company = String(row[compCol !== -1 ? compCol : 0] || '').trim();
            if (!company) continue;
            if (tpCol !== -1 && String(row[tpCol] || '').trim()) addBrand('toothpaste', company, row[tpCol]);
            if (tbCol !== -1 && String(row[tbCol] || '').trim()) addBrand('toothbrush', company, row[tbCol]);
            if (mwCol !== -1 && String(row[mwCol] || '').trim()) addBrand('mouthwash', company, row[mwCol]);
          } else if (catCol !== -1) {
            const rawCat = String(row[catCol] || '').trim().toLowerCase();
            const company = String(row[compCol !== -1 ? compCol : 1] || '').trim();
            const brand = String(row[brandCol !== -1 ? brandCol : 2] || '').trim();
            if (!company) continue;
            if (rawCat.indexOf('paste') !== -1) {
              addBrand('toothpaste', company, brand);
            } else if (rawCat.indexOf('brush') !== -1) {
              addBrand('toothbrush', company, brand);
            } else if (rawCat.indexOf('wash') !== -1) {
              addBrand('mouthwash', company, brand);
            } else {
              addBrand('toothpaste', company, brand);
              addBrand('toothbrush', company, brand);
              addBrand('mouthwash', company, brand);
            }
          } else {
            const company = String(row[compCol !== -1 ? compCol : 0] || '').trim();
            const brand = String(row[brandCol !== -1 ? brandCol : 1] || '').trim();
            if (!company) continue;
            addBrand('toothpaste', company, brand);
            addBrand('toothbrush', company, brand);
            addBrand('mouthwash', company, brand);
          }
        }
      }
    }

    const skuRanges = [];
    let hasSheetSku = false;
    let skuSheetName = '';

    const skuSheet = findSheetByNames(ss, [
      'sku_ranges',
      'sku size range',
      'sku range',
      'sku'
    ]);

    if (skuSheet) {
      skuSheetName = skuSheet.getName();
      const skuData = skuSheet.getDataRange().getValues();
      for (let i = 1; i < skuData.length; i++) {
        const range = String(skuData[i][0] || '').trim();
        if (range && skuRanges.indexOf(range) === -1) {
          skuRanges.push(range);
          hasSheetSku = true;
        }
      }
    }

    return ContentService.createTextOutput(
      JSON.stringify({
        catalog: catalog,
        skuRanges: skuRanges,
        hasSheetCatalog: hasSheetCatalog,
        hasSheetSku: hasSheetSku,
        catalogSheetName: catalogSheetName,
        skuSheetName: skuSheetName
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  if (type === 'admin_data') {
    const outletsData = ss.getSheetByName('Outlets').getDataRange().getValues();
    const outlets = [];
    for (let i = 1; i < outletsData.length; i++) {
      if (!outletsData[i][0]) continue;
      outlets.push({
        outletId: String(outletsData[i][0]).trim(),
        internId: String(outletsData[i][1]).trim(),
        outletName: String(outletsData[i][2]).trim(),
        outletType: String(outletsData[i][3]).trim(),
        mobile: String(outletsData[i][4] || '').trim(),
        address: String(outletsData[i][5] || '').trim(),
        lat: parseFloat(outletsData[i][6]) || null,
        lng: parseFloat(outletsData[i][7]) || null,
        date: formatSheetDate(outletsData[i][8]),
        time: String(outletsData[i][9] || '').trim(),
        photoUrl: String(outletsData[i][10] || '').trim(),
        locationName: String(outletsData[i][11] || '').trim(),
        town: String(outletsData[i][12] || '').trim(),
        channel: String(outletsData[i][13] || '').trim()
      });
    }

    const usersData = ss.getSheetByName('Users').getDataRange().getValues();
    const users = [];
    for (let i = 1; i < usersData.length; i++) {
      if (usersData[i][0]) {
        users.push({
          username: String(usersData[i][0]).trim(),
          fullName: String(usersData[i][1] || '').trim(),
          userType: String(usersData[i][2] || 'intern').trim(),
          password: String(usersData[i][3] || '').trim(),
          status: String(usersData[i][4] || 'Active').trim()
        });
      }
    }

    return ContentService.createTextOutput(
      JSON.stringify({ outlets: outlets.reverse(), users: users })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  if (type === 'coverage') {
    const internId = String(e.parameter.internId || '').trim().toLowerCase();
    const targetDate = formatSheetDate(e.parameter.date || '');
    const outletsData = ss.getSheetByName('Outlets').getDataRange().getValues();
    const covered = [];

    for (let i = 1; i < outletsData.length; i++) {
      const rowIntern = String(outletsData[i][1] || '').trim().toLowerCase();
      const rowDate = formatSheetDate(outletsData[i][8]);
      if (rowIntern === internId && (!targetDate || rowDate === targetDate)) {
        covered.push({
          outletId: String(outletsData[i][0]).trim(),
          internId: String(outletsData[i][1]).trim(),
          outletName: String(outletsData[i][2]).trim(),
          outletType: String(outletsData[i][3]).trim(),
          mobile: String(outletsData[i][4] || '').trim(),
          address: String(outletsData[i][5] || '').trim(),
          lat: parseFloat(outletsData[i][6]) || null,
          lng: parseFloat(outletsData[i][7]) || null,
          date: rowDate,
          time: String(outletsData[i][9] || '').trim(),
          photoUrl: String(outletsData[i][10] || '').trim(),
          locationName: String(outletsData[i][11] || '').trim(),
          town: String(outletsData[i][12] || '').trim(),
          channel: String(outletsData[i][13] || '').trim()
        });
      }
    }

    return ContentService.createTextOutput(
      JSON.stringify({ outlets: covered.reverse() })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  // Daily route points (merges Route_Logs + Outlets coordinates for the intern & date)
  const internId = String(e.parameter.internId || '').trim().toLowerCase();
  const targetDate = formatSheetDate(e.parameter.date || '');
  const points = [];
  const seenKeys = {};
  const availableDatesMap = {};

  const routeSheet = ss.getSheetByName('Route_Logs');
  if (routeSheet) {
    const routeData = routeSheet.getDataRange().getValues();
    for (let i = 1; i < routeData.length; i++) {
      const rowIntern = String(routeData[i][1] || '').trim().toLowerCase();
      const rowDate = formatSheetDate(routeData[i][2]);
      const lat = parseFloat(routeData[i][4]);
      const lng = parseFloat(routeData[i][5]);
      if (rowIntern === internId && !isNaN(lat) && !isNaN(lng)) {
        if (rowDate) availableDatesMap[rowDate] = true;
        if (!targetDate || rowDate === targetDate) {
          const timeVal = String(routeData[i][3] || '').trim();
          const key = `${lat.toFixed(5)}_${lng.toFixed(5)}_${timeVal}`;
          if (!seenKeys[key]) {
            seenKeys[key] = true;
            points.push({ time: timeVal, lat: lat, lng: lng });
          }
        }
      }
    }
  }

  const outletsSheet = ss.getSheetByName('Outlets');
  if (outletsSheet) {
    const outletsData = outletsSheet.getDataRange().getValues();
    for (let i = 1; i < outletsData.length; i++) {
      const rowIntern = String(outletsData[i][1] || '').trim().toLowerCase();
      const rowDate = formatSheetDate(outletsData[i][8]);
      const lat = parseFloat(outletsData[i][6]);
      const lng = parseFloat(outletsData[i][7]);
      if (rowIntern === internId && !isNaN(lat) && !isNaN(lng)) {
        if (rowDate) availableDatesMap[rowDate] = true;
        if (!targetDate || rowDate === targetDate) {
          const timeVal = String(outletsData[i][9] || '').trim();
          const key = `${lat.toFixed(5)}_${lng.toFixed(5)}_${timeVal}`;
          if (!seenKeys[key]) {
            seenKeys[key] = true;
            points.push({
              time: timeVal,
              label: String(outletsData[i][2] || '').trim(),
              lat: lat,
              lng: lng
            });
          }
        }
      }
    }
  }

  const availableDates = Object.keys(availableDatesMap).sort().reverse();

  return ContentService.createTextOutput(
    JSON.stringify({ points: points, availableDates: availableDates })
  ).setMimeType(ContentService.MimeType.JSON);
}

// ============================================================================
// 3. INTERACTIVE MULTI-SELECT GOOGLE SHEETS DASHBOARD ENGINE
//    Adds "Colgate Dashboard" menu to your Google Sheet & live onEdit filters
// ============================================================================
const DASHBOARD_SHEET_NAME = 'Dashboard';

const DASHBOARD_TOWNS = [
  'Halishahar',
  'Potenga',
  'Bahaddarhat',
  'Basabo',
  'Gulshan',
  'Uttara',
  'Dhania',
  'Jatrabari',
  'Chawkbazar',
  'Chawkbazar WS',
  'Mohammadpur',
  'Dhanmondi',
  'Mirpur',
  'Pallabi'
];

const DASHBOARD_CHANNELS = ['ROB', 'DCC'];

const DASHBOARD_CATEGORIES = [
  { label: 'Toothpaste', key: 'toothpaste' },
  { label: 'Toothbrush', key: 'toothbrush' },
  { label: 'Mouthwash', key: 'mouthwash' }
];

// Adds custom menu automatically whenever you open your Google Sheet
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Colgate Dashboard')
    .addItem('1. Setup / Rebuild Dashboard Tab', 'setupInteractiveDashboard')
    .addItem('2. Refresh KPIs & Sync New Dates', 'refreshDashboard')
    .addItem('3. Reset All Filters to ALL', 'resetDashboardFilters')
    .addToUi();
}

// Automatically recalculates the entire Dashboard whenever you click ANY filter checkbox
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const sheet = e.range.getSheet();
    if (sheet.getName() !== DASHBOARD_SHEET_NAME) return;
    if (e.range.getColumn() !== 1) return;

    const editedRow = e.range.getRow();
    const sections = getDashboardFilterSections_(sheet);
    const sectionKeys = ['category', 'channel', 'town', 'date'];

    let targetSection = null;
    for (let i = 0; i < sectionKeys.length; i++) {
      const sec = sections[sectionKeys[i]];
      if (sec && editedRow >= sec.allRow && editedRow <= sec.endRow) {
        targetSection = sec;
        break;
      }
    }
    if (!targetSection) return;

    const newVal = e.range.getValue() === true;
    const itemCount = targetSection.endRow - targetSection.allRow;

    if (editedRow === targetSection.allRow) {
      if (newVal) {
        // Checking "All ..." unchecks all individual items in that filter block
        if (itemCount > 0) {
          const falseCol = [];
          for (let r = 0; r < itemCount; r++) falseCol.push([false]);
          sheet.getRange(targetSection.allRow + 1, 1, itemCount, 1).setValues(falseCol);
        }
      } else {
        // If user unchecks "All ..." while no individual items are checked, keep "All ..." checked
        let anyChecked = false;
        if (itemCount > 0) {
          const vals = sheet.getRange(targetSection.allRow + 1, 1, itemCount, 1).getValues();
          for (let r = 0; r < vals.length; r++) {
            if (vals[r][0] === true) {
              anyChecked = true;
              break;
            }
          }
        }
        if (!anyChecked) {
          sheet.getRange(targetSection.allRow, 1).setValue(true);
        }
      }
    } else {
      if (newVal) {
        // Checking any specific item automatically unchecks "All ..."
        sheet.getRange(targetSection.allRow, 1).setValue(false);
      } else {
        // If user unchecks the last checked item, automatically re-check "All ..."
        let anyChecked = false;
        if (itemCount > 0) {
          const vals = sheet.getRange(targetSection.allRow + 1, 1, itemCount, 1).getValues();
          for (let r = 0; r < vals.length; r++) {
            if (vals[r][0] === true) {
              anyChecked = true;
              break;
            }
          }
        }
        if (!anyChecked) {
          sheet.getRange(targetSection.allRow, 1).setValue(true);
        }
      }
    }

    refreshDashboard();
  } catch (err) {
    // Prevent silent edit crashes
  }
}

// One-click builder: creates & styles the complete Dashboard tab
function setupInteractiveDashboard() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(DASHBOARD_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(DASHBOARD_SHEET_NAME);
  } else {
    sheet.clear();
    sheet.clearConditionalFormatRules();
  }

  sheet.setHiddenGridlines(true);

  // Set clean column widths (A:B = Filters, C = Spacer, D:O = 4 KPI Cards & 3 Ranking Tables)
  const colWidths = {
    1: 34,  // A: Checkbox
    2: 155, // B: Filter Label
    3: 22,  // C: Spacer
    4: 50,  // D: ND Rank
    5: 145, // E: ND Company
    6: 62,  // F: ND Outlets
    7: 72,  // G: ND %
    8: 50,  // H: WD Rank
    9: 145, // I: WD Company
    10: 76, // J: WD Presence Vol
    11: 72, // K: WD %
    12: 50, // L: SOS Rank
    13: 145,// M: SOS Company
    14: 72, // N: SOS Brand Vol
    15: 72  // O: SOS %
  };
  Object.keys(colWidths).forEach(function (colIdx) {
    sheet.setColumnWidth(Number(colIdx), colWidths[colIdx]);
  });

  // Row heights for header & KPI cards
  sheet.setRowHeight(1, 38);
  sheet.setRowHeight(2, 24);
  sheet.setRowHeight(3, 12);
  sheet.setRowHeight(4, 26);
  sheet.setRowHeight(5, 42);
  sheet.setRowHeight(6, 22);
  sheet.setRowHeight(7, 14);
  sheet.setRowHeight(8, 28);
  sheet.setRowHeight(9, 26);

  // Title Banner (A1:O2)
  sheet.getRange('A1:O1').merge()
    .setValue('COLGATE RETAIL CENSUS — INTERACTIVE MULTI-SELECT KPI DASHBOARD')
    .setBackground('#CE1126')
    .setFontColor('#FFFFFF')
    .setFontFamily('Arial')
    .setFontSize(14)
    .setFontWeight('bold')
    .setVerticalAlignment('middle')
    .setHorizontalAlignment('left');

  sheet.getRange('A2:O2').merge()
    .setValue('Check single, multiple, or All boxes on the left to filter KPIs & Company Rankings live.')
    .setBackground('#991B1B')
    .setFontColor('#FEE2E2')
    .setFontFamily('Arial')
    .setFontSize(10)
    .setVerticalAlignment('middle')
    .setHorizontalAlignment('left');

  // --- LEFT SIDE: 4 INTERACTIVE MULTI-SELECT CHECKBOX FILTER BLOCKS (A:B) ---
  let curRow = 4;

  // Filter 1: Product Type
  curRow = buildFilterBlock_(
    sheet,
    curRow,
    'FILTER: PRODUCT TYPE',
    'All Categories',
    DASHBOARD_CATEGORIES.map(function (c) { return c.label; })
  );
  curRow += 1;

  // Filter 2: Channel
  curRow = buildFilterBlock_(
    sheet,
    curRow,
    'FILTER: CHANNEL',
    'All Channels',
    DASHBOARD_CHANNELS
  );
  curRow += 1;

  // Filter 3: Town (all 14 towns)
  curRow = buildFilterBlock_(
    sheet,
    curRow,
    'FILTER: TOWN',
    'All Towns',
    DASHBOARD_TOWNS
  );
  curRow += 1;

  // Filter 4: Date (populated dynamically from Outlets)
  const uniqueDates = getUniqueOutletDates_(ss);
  buildFilterBlock_(
    sheet,
    curRow,
    'FILTER: DATE',
    'All Dates',
    uniqueDates
  );

  // --- TOP RIGHT: 4 EXECUTIVE KPI CARDS (D4:O6) ---
  styleKpiCard_(sheet, 'D4:F4', 'D5:F5', 'D6:F6', 'TOTAL OUTLETS', '#1E293B', '#F8FAFC', '#0F172A');
  styleKpiCard_(sheet, 'G4:I4', 'G5:I5', 'G6:I6', 'COLGATE ND % (Numerical Dist.)', '#CE1126', '#FFF1F2', '#9F1239');
  styleKpiCard_(sheet, 'J4:L4', 'J5:L5', 'J6:L6', 'COLGATE WD % (Weighted Dist.)', '#1D4ED8', '#EFF6FF', '#1E3A8A');
  styleKpiCard_(sheet, 'M4:O4', 'M5:O5', 'M6:O6', 'COLGATE SOS % (Share of Shelf)', '#047857', '#ECFDF5', '#065F46');

  // --- BOTTOM RIGHT: 3 SIDE-BY-SIDE COMPANY RANKING TABLES (D8:O...) ---
  // Section Banner Row 8
  sheet.getRange('D8:G8').merge()
    .setValue('1. ND % COMPANY RANKING (All Selected Categories)')
    .setBackground('#CE1126').setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(10)
    .setHorizontalAlignment('center').setVerticalAlignment('middle');

  sheet.getRange('H8:K8').merge()
    .setValue('2. WD % COMPANY RANKING (Toothpaste Only)')
    .setBackground('#1E3A8A').setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(10)
    .setHorizontalAlignment('center').setVerticalAlignment('middle');

  sheet.getRange('L8:O8').merge()
    .setValue('3. SOS % COMPANY RANKING (Toothpaste Only)')
    .setBackground('#047857').setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(10)
    .setHorizontalAlignment('center').setVerticalAlignment('middle');

  // Column Header Row 9
  const tableHeaders = [[
    'Rank', 'Company Name', 'Outlets', 'ND %',
    'Rank', 'Company Name', 'Outlet Vol', 'WD %',
    'Rank', 'Company Name', 'Brand Vol', 'SOS %'
  ]];
  sheet.getRange('D9:O9')
    .setValues(tableHeaders)
    .setBackground('#F1F5F9')
    .setFontColor('#0F172A')
    .setFontWeight('bold')
    .setFontSize(9)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setBorder(true, true, true, true, true, true, '#CBD5E1', SpreadsheetApp.BorderStyle.SOLID);

  refreshDashboard();
  ss.setActiveSheet(sheet);
}

// Resets all 4 filters back to ALL and recalculates
function resetDashboardFilters() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(DASHBOARD_SHEET_NAME);
  if (!sheet) {
    setupInteractiveDashboard();
    return;
  }
  const sections = getDashboardFilterSections_(sheet);
  ['category', 'channel', 'town', 'date'].forEach(function (k) {
    const sec = sections[k];
    if (!sec) return;
    sheet.getRange(sec.allRow, 1).setValue(true);
    const count = sec.endRow - sec.allRow;
    if (count > 0) {
      const falseVals = [];
      for (let i = 0; i < count; i++) falseVals.push([false]);
      sheet.getRange(sec.allRow + 1, 1, count, 1).setValues(falseVals);
    }
  });
  refreshDashboard();
}

// Helper: draws one styled checkbox filter block in A:B
function buildFilterBlock_(sheet, startRow, headerTitle, allLabel, items) {
  sheet.getRange(startRow, 1, 1, 2).merge()
    .setValue(headerTitle)
    .setBackground('#1E293B')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(9)
    .setVerticalAlignment('middle');
  sheet.setRowHeight(startRow, 24);

  const allRow = startRow + 1;
  sheet.getRange(allRow, 1).insertCheckboxes().setValue(true);
  sheet.getRange(allRow, 2).setValue(allLabel).setFontWeight('bold').setFontSize(9).setFontColor('#CE1126');
  sheet.getRange(allRow, 1, 1, 2).setBackground('#FFF1F2');

  let lastRow = allRow;
  if (items && items.length > 0) {
    const labelCol = items.map(function (item) { return [item]; });
    const checkCol = items.map(function () { return [false]; });
    sheet.getRange(allRow + 1, 1, items.length, 1).insertCheckboxes().setValues(checkCol);
    sheet.getRange(allRow + 1, 2, items.length, 1).setValues(labelCol).setFontSize(9).setFontColor('#1E293B');
    sheet.getRange(allRow + 1, 1, items.length, 2).setBackground('#FFFFFF');
    lastRow = allRow + items.length;
  }

  sheet.getRange(startRow, 1, lastRow - startRow + 1, 2)
    .setBorder(true, true, true, true, false, true, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);

  return lastRow + 1;
}

// Helper: styles one KPI card (title, big value, subtitle)
function styleKpiCard_(sheet, titleRange, valueRange, subRange, titleText, headerBg, bodyBg, valueColor) {
  sheet.getRange(titleRange).merge()
    .setValue(titleText)
    .setBackground(headerBg)
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(9)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  sheet.getRange(valueRange).merge()
    .setValue('--')
    .setBackground(bodyBg)
    .setFontColor(valueColor)
    .setFontWeight('bold')
    .setFontSize(20)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  sheet.getRange(subRange).merge()
    .setValue('')
    .setBackground(bodyBg)
    .setFontColor('#475569')
    .setFontSize(8)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  const topLeft = sheet.getRange(titleRange).getCell(1, 1);
  sheet.getRange(topLeft.getRow(), topLeft.getColumn(), 3, 3)
    .setBorder(true, true, true, true, false, false, headerBg, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
}

// Helper: finds exact row coordinates of each filter section in Column A:B
function getDashboardFilterSections_(sheet) {
  const maxRow = Math.max(sheet.getLastRow(), 60);
  const colB = sheet.getRange(1, 2, maxRow, 1).getValues();
  const colA = sheet.getRange(1, 1, maxRow, 1).getValues();
  const headers = [];

  for (let r = 0; r < maxRow; r++) {
    const label = String(colA[r][0] || colB[r][0] || '').trim().toUpperCase();
    if (label === 'FILTER: PRODUCT TYPE') headers.push({ key: 'category', headerRow: r + 1 });
    else if (label === 'FILTER: CHANNEL') headers.push({ key: 'channel', headerRow: r + 1 });
    else if (label === 'FILTER: TOWN') headers.push({ key: 'town', headerRow: r + 1 });
    else if (label === 'FILTER: DATE') headers.push({ key: 'date', headerRow: r + 1 });
  }

  const result = {};
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    const limitRow = i + 1 < headers.length ? headers[i + 1].headerRow - 1 : maxRow;
    let endRow = h.headerRow + 1;
    for (let r = h.headerRow + 1; r <= limitRow; r++) {
      if (String(colB[r - 1][0] || '').trim() !== '') {
        endRow = r;
      } else {
        break;
      }
    }
    result[h.key] = {
      headerRow: h.headerRow,
      allRow: h.headerRow + 1,
      endRow: endRow
    };
  }
  return result;
}

// Helper: extracts unique formatted YYYY-MM-DD dates from Outlets (newest first)
function getUniqueOutletDates_(ss) {
  const outletsSheet = ss.getSheetByName('Outlets');
  if (!outletsSheet || outletsSheet.getLastRow() < 2) return [];
  const data = outletsSheet.getDataRange().getValues();
  const dateMap = {};
  for (let i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    const d = formatSheetDate(data[i][8]);
    if (d) dateMap[d] = true;
  }
  return Object.keys(dateMap).sort().reverse();
}

// Helper: keeps the Date filter checkbox list synced with newly submitted dates without losing selections
function syncDateFilterList_(ss, sheet, dateSec) {
  if (!dateSec) return;
  const uniqueDates = getUniqueOutletDates_(ss);
  const existingCount = dateSec.endRow - dateSec.allRow;
  const checkedDates = {};
  const allChecked = sheet.getRange(dateSec.allRow, 1).getValue() === true;

  if (existingCount > 0) {
    const existingRange = sheet.getRange(dateSec.allRow + 1, 1, existingCount, 2).getValues();
    for (let i = 0; i < existingRange.length; i++) {
      const label = formatSheetDate(existingRange[i][1]);
      if (label && existingRange[i][0] === true) {
        checkedDates[label] = true;
      }
    }
  }

  // Check if list changed
  let needsRewrite = existingCount !== uniqueDates.length;
  if (!needsRewrite && existingCount > 0) {
    const labels = sheet.getRange(dateSec.allRow + 1, 2, existingCount, 1).getValues();
    for (let i = 0; i < uniqueDates.length; i++) {
      if (formatSheetDate(labels[i][0]) !== uniqueDates[i]) {
        needsRewrite = true;
        break;
      }
    }
  }

  if (!needsRewrite) return;

  // Clear old date rows below All Dates
  const clearRows = Math.max(existingCount + 5, 20);
  sheet.getRange(dateSec.allRow + 1, 1, clearRows, 2).clearContent().clearDataValidations().setBackground(null).setBorder(false, false, false, false, false, false);

  if (uniqueDates.length > 0) {
    const checkCol = uniqueDates.map(function (d) { return [!allChecked && Boolean(checkedDates[d])]; });
    const labelCol = uniqueDates.map(function (d) { return ["'" + d]; });
    sheet.getRange(dateSec.allRow + 1, 1, uniqueDates.length, 1).insertCheckboxes().setValues(checkCol);
    sheet.getRange(dateSec.allRow + 1, 2, uniqueDates.length, 1).setValues(labelCol).setFontSize(9).setFontColor('#1E293B');
    sheet.getRange(dateSec.allRow + 1, 1, uniqueDates.length, 2).setBackground('#FFFFFF');
    sheet.getRange(dateSec.headerRow, 1, uniqueDates.length + 2, 2)
      .setBorder(true, true, true, true, false, true, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);
  }
}

// Helper: reads selected values from a filter section (returns null if ALL is active)
function readSelectedFilterValues_(sheet, sec, formatAsDate) {
  if (!sec) return null;
  const allChecked = sheet.getRange(sec.allRow, 1).getValue() === true;
  if (allChecked) return null;
  const count = sec.endRow - sec.allRow;
  if (count <= 0) return null;

  const vals = sheet.getRange(sec.allRow + 1, 1, count, 2).getValues();
  const selected = [];
  for (let i = 0; i < vals.length; i++) {
    if (vals[i][0] === true) {
      const raw = formatAsDate ? formatSheetDate(vals[i][1]) : String(vals[i][1] || '').trim();
      if (raw) selected.push(raw);
    }
  }
  return selected.length > 0 ? selected : null;
}

// Core KPI & Ranking Calculation Engine
function refreshDashboard() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(DASHBOARD_SHEET_NAME);
  if (!sheet) return;

  // 1. Sync Date checkboxes with latest Outlets data
  let sections = getDashboardFilterSections_(sheet);
  syncDateFilterList_(ss, sheet, sections.date);
  sections = getDashboardFilterSections_(sheet);

  // 2. Read active multi-select filters
  const selCategoriesRaw = readSelectedFilterValues_(sheet, sections.category, false);
  const selChannels = readSelectedFilterValues_(sheet, sections.channel, false);
  const selTowns = readSelectedFilterValues_(sheet, sections.town, false);
  const selDates = readSelectedFilterValues_(sheet, sections.date, true);

  const activeCategoryKeys = selCategoriesRaw
    ? selCategoriesRaw.map(function (c) { return c.toLowerCase(); })
    : ['toothpaste', 'toothbrush', 'mouthwash'];
  const includesToothpaste = activeCategoryKeys.indexOf('toothpaste') !== -1;

  const selChannelLower = selChannels ? selChannels.map(function (x) { return x.toLowerCase(); }) : null;
  const selTownLower = selTowns ? selTowns.map(function (x) { return x.toLowerCase(); }) : null;

  // 3. Filter Outlets (Denominator for Total Outlets & ND% = all matching outlets)
  const outletsSheet = ss.getSheetByName('Outlets');
  const outletsData = outletsSheet && outletsSheet.getLastRow() >= 2 ? outletsSheet.getDataRange().getValues() : [];
  const filteredOutletMap = {};

  for (let i = 1; i < outletsData.length; i++) {
    const row = outletsData[i];
    const outletId = String(row[0] || '').trim();
    if (!outletId) continue;

    const rowDate = formatSheetDate(row[8]);
    const rowTown = String(row[12] || '').trim().toLowerCase();
    const rowChannel = String(row[13] || '').trim().toLowerCase();

    if (selDates && selDates.indexOf(rowDate) === -1) continue;
    if (selTownLower && selTownLower.indexOf(rowTown) === -1) continue;
    if (selChannelLower && selChannelLower.indexOf(rowChannel) === -1) continue;

    filteredOutletMap[outletId] = true;
  }

  const totalOutlets = Object.keys(filteredOutletMap).length;

  // 4. Process Products for matching filtered outlets
  const productsSheet = ss.getSheetByName('Products');
  const productsData = productsSheet && productsSheet.getLastRow() >= 2 ? productsSheet.getDataRange().getValues() : [];

  const companyNdOutlets = {};     // company -> { outletId: true } (for selected categories)
  const colgateNdOutlets = {};     // { outletId: true }

  const outletTpTotalQty = {};     // outletId -> total toothpaste qty across ALL companies
  const companyTpOutlets = {};     // company -> { outletId: true } (toothpaste only)
  const companyTpOwnQty = {};      // company -> total toothpaste qty of that company
  const colgateTpOutlets = {};     // { outletId: true } (toothpaste only)
  let colgateOwnTpQty = 0;
  let totalMarketTpQty = 0;

  for (let i = 1; i < productsData.length; i++) {
    const row = productsData[i];
    const outletId = String(row[1] || '').trim();
    if (!filteredOutletMap[outletId]) continue;

    const category = String(row[2] || '').trim().toLowerCase();
    const company = String(row[3] || '').trim();
    const qty = parseFloat(row[6]) || 0;
    if (!company) continue;

    const isColgate = company.toLowerCase().indexOf('colgate') !== -1;

    // ND calculation across selected product category/categories
    if (activeCategoryKeys.indexOf(category) !== -1) {
      if (!companyNdOutlets[company]) companyNdOutlets[company] = {};
      companyNdOutlets[company][outletId] = true;
      if (isColgate) colgateNdOutlets[outletId] = true;
    }

    // WD & SOS calculation (Toothpaste only)
    if (category === 'toothpaste') {
      outletTpTotalQty[outletId] = (outletTpTotalQty[outletId] || 0) + qty;
      totalMarketTpQty += qty;

      if (!companyTpOutlets[company]) companyTpOutlets[company] = {};
      companyTpOutlets[company][outletId] = true;
      companyTpOwnQty[company] = (companyTpOwnQty[company] || 0) + qty;

      if (isColgate) {
        colgateTpOutlets[outletId] = true;
        colgateOwnTpQty += qty;
      }
    }
  }

  // 5. Compute Colgate KPI Cards
  const colgateNdCount = Object.keys(colgateNdOutlets).length;
  const colgateNdPct = totalOutlets > 0 ? colgateNdCount / totalOutlets : 0;

  let colgatePresenceTpVol = 0;
  Object.keys(colgateTpOutlets).forEach(function (oid) {
    colgatePresenceTpVol += (outletTpTotalQty[oid] || 0);
  });
  const colgateWdPct = totalMarketTpQty > 0 ? colgatePresenceTpVol / totalMarketTpQty : 0;
  const colgateSosPct = totalMarketTpQty > 0 ? colgateOwnTpQty / totalMarketTpQty : 0;

  // Update Active Filter Summary Banner (Row 2)
  const tz = Session.getScriptTimeZone() || 'GMT+6';
  const updatedTime = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd hh:mm:ss a');
  const summaryText =
    'Active Filters — Category: ' + (selCategoriesRaw ? selCategoriesRaw.join(', ') : 'All') +
    '  |  Channel: ' + (selChannels ? selChannels.join(', ') : 'All') +
    '  |  Town: ' + (selTowns ? selTowns.join(', ') : 'All') +
    '  |  Date: ' + (selDates ? selDates.join(', ') : 'All') +
    '   (Updated: ' + updatedTime + ')';
  sheet.getRange('A2').setValue(summaryText);

  // Write KPI Card 1: Total Outlets
  sheet.getRange('D5').setValue(totalOutlets).setNumberFormat('#,##0');
  sheet.getRange('D6').setValue('Surveyed outlets matching Date, Town & Channel');

  // Write KPI Card 2: Colgate ND %
  sheet.getRange('G5').setValue(colgateNdPct).setNumberFormat('0.0%');
  sheet.getRange('G6').setValue(colgateNdCount + ' of ' + totalOutlets + ' outlets present');

  // Write KPI Card 3 & 4: Colgate WD % & SOS % (Toothpaste Only)
  if (includesToothpaste) {
    sheet.getRange('J5').setValue(colgateWdPct).setNumberFormat('0.0%').setFontSize(20);
    sheet.getRange('J6').setValue('Vol: ' + colgatePresenceTpVol + ' / ' + totalMarketTpQty + ' (Toothpaste)');

    sheet.getRange('M5').setValue(colgateSosPct).setNumberFormat('0.0%').setFontSize(20);
    sheet.getRange('M6').setValue('Colgate: ' + colgateOwnTpQty + ' / ' + totalMarketTpQty + ' units');
  } else {
    sheet.getRange('J5').setValue('N/A').setNumberFormat('@').setFontSize(18);
    sheet.getRange('J6').setValue('Applicable to Toothpaste only');

    sheet.getRange('M5').setValue('N/A').setNumberFormat('@').setFontSize(18);
    sheet.getRange('M6').setValue('Applicable to Toothpaste only');
  }

  // 6. Build 3 Independent Company Ranking Lists (ND, WD, SOS)
  const ndRanking = Object.keys(companyNdOutlets).map(function (comp) {
    const count = Object.keys(companyNdOutlets[comp]).length;
    return {
      company: comp,
      metric: count,
      pct: totalOutlets > 0 ? count / totalOutlets : 0
    };
  }).sort(function (a, b) {
    return b.pct - a.pct || b.metric - a.metric || a.company.localeCompare(b.company);
  });

  const wdRanking = includesToothpaste
    ? Object.keys(companyTpOutlets).map(function (comp) {
        let presenceVol = 0;
        Object.keys(companyTpOutlets[comp]).forEach(function (oid) {
          presenceVol += (outletTpTotalQty[oid] || 0);
        });
        return {
          company: comp,
          metric: presenceVol,
          pct: totalMarketTpQty > 0 ? presenceVol / totalMarketTpQty : 0
        };
      }).sort(function (a, b) {
        return b.pct - a.pct || b.metric - a.metric || a.company.localeCompare(b.company);
      })
    : [];

  const sosRanking = includesToothpaste
    ? Object.keys(companyTpOwnQty).map(function (comp) {
        const ownVol = companyTpOwnQty[comp] || 0;
        return {
          company: comp,
          metric: ownVol,
          pct: totalMarketTpQty > 0 ? ownVol / totalMarketTpQty : 0
        };
      }).sort(function (a, b) {
        return b.pct - a.pct || b.metric - a.metric || a.company.localeCompare(b.company);
      })
    : [];

  // 7. Write 3 Side-by-Side Ranking Tables starting at Row 10 (D10:O...)
  const prevLastRow = Math.max(sheet.getLastRow(), 60);
  if (prevLastRow >= 10) {
    sheet.getRange(10, 4, prevLastRow - 9, 12)
      .clearContent()
      .setBackground(null)
      .setFontWeight('normal')
      .setFontColor('#0F172A')
      .setBorder(false, false, false, false, false, false);
  }

  const maxRows = Math.max(ndRanking.length, wdRanking.length, sosRanking.length, 1);
  const outputRows = [];
  const bgRows = [];
  const weightRows = [];
  const colorRows = [];

  for (let i = 0; i < maxRows; i++) {
    const nd = ndRanking[i];
    const wd = wdRanking[i];
    const sos = sosRanking[i];

    const rowData = [
      nd ? i + 1 : (i === 0 ? '-' : ''),
      nd ? nd.company : (i === 0 ? 'No matching data' : ''),
      nd ? nd.metric : '',
      nd ? nd.pct : '',

      wd ? i + 1 : (i === 0 ? '-' : ''),
      wd ? wd.company : (i === 0 ? (includesToothpaste ? 'No toothpaste data' : 'Toothpaste only') : ''),
      wd ? wd.metric : '',
      wd ? wd.pct : '',

      sos ? i + 1 : (i === 0 ? '-' : ''),
      sos ? sos.company : (i === 0 ? (includesToothpaste ? 'No toothpaste data' : 'Toothpaste only') : ''),
      sos ? sos.metric : '',
      sos ? sos.pct : ''
    ];
    outputRows.push(rowData);

    const stripe = i % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
    const ndIsColgate = nd && nd.company.toLowerCase().indexOf('colgate') !== -1;
    const wdIsColgate = wd && wd.company.toLowerCase().indexOf('colgate') !== -1;
    const sosIsColgate = sos && sos.company.toLowerCase().indexOf('colgate') !== -1;

    bgRows.push([
      ndIsColgate ? '#FFF1F2' : stripe, ndIsColgate ? '#FFF1F2' : stripe, ndIsColgate ? '#FFF1F2' : stripe, ndIsColgate ? '#FFF1F2' : stripe,
      wdIsColgate ? '#EFF6FF' : stripe, wdIsColgate ? '#EFF6FF' : stripe, wdIsColgate ? '#EFF6FF' : stripe, wdIsColgate ? '#EFF6FF' : stripe,
      sosIsColgate ? '#ECFDF5' : stripe, sosIsColgate ? '#ECFDF5' : stripe, sosIsColgate ? '#ECFDF5' : stripe, sosIsColgate ? '#ECFDF5' : stripe
    ]);

    weightRows.push([
      ndIsColgate ? 'bold' : 'normal', ndIsColgate ? 'bold' : 'normal', ndIsColgate ? 'bold' : 'normal', 'bold',
      wdIsColgate ? 'bold' : 'normal', wdIsColgate ? 'bold' : 'normal', wdIsColgate ? 'bold' : 'normal', 'bold',
      sosIsColgate ? 'bold' : 'normal', sosIsColgate ? 'bold' : 'normal', sosIsColgate ? 'bold' : 'normal', 'bold'
    ]);

    colorRows.push([
      ndIsColgate ? '#CE1126' : '#334155', ndIsColgate ? '#CE1126' : '#0F172A', ndIsColgate ? '#CE1126' : '#475569', ndIsColgate ? '#CE1126' : '#0F172A',
      wdIsColgate ? '#1D4ED8' : '#334155', wdIsColgate ? '#1D4ED8' : '#0F172A', wdIsColgate ? '#1D4ED8' : '#475569', wdIsColgate ? '#1D4ED8' : '#0F172A',
      sosIsColgate ? '#047857' : '#334155', sosIsColgate ? '#047857' : '#0F172A', sosIsColgate ? '#047857' : '#475569', sosIsColgate ? '#047857' : '#0F172A'
    ]);
  }

  const dataRange = sheet.getRange(10, 4, maxRows, 12);
  dataRange
    .setValues(outputRows)
    .setBackgrounds(bgRows)
    .setFontWeights(weightRows)
    .setFontColors(colorRows)
    .setFontSize(9)
    .setVerticalAlignment('middle')
    .setBorder(true, true, true, true, true, true, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);

  // Alignments & Number Formats per column
  sheet.getRange(10, 4, maxRows, 1).setHorizontalAlignment('center');
  sheet.getRange(10, 5, maxRows, 1).setHorizontalAlignment('left');
  sheet.getRange(10, 6, maxRows, 1).setHorizontalAlignment('right').setNumberFormat('#,##0');
  sheet.getRange(10, 7, maxRows, 1).setHorizontalAlignment('right').setNumberFormat('0.0%');

  sheet.getRange(10, 8, maxRows, 1).setHorizontalAlignment('center');
  sheet.getRange(10, 9, maxRows, 1).setHorizontalAlignment('left');
  sheet.getRange(10, 10, maxRows, 1).setHorizontalAlignment('right').setNumberFormat('#,##0');
  sheet.getRange(10, 11, maxRows, 1).setHorizontalAlignment('right').setNumberFormat('0.0%');

  sheet.getRange(10, 12, maxRows, 1).setHorizontalAlignment('center');
  sheet.getRange(10, 13, maxRows, 1).setHorizontalAlignment('left');
  sheet.getRange(10, 14, maxRows, 1).setHorizontalAlignment('right').setNumberFormat('#,##0');
  sheet.getRange(10, 15, maxRows, 1).setHorizontalAlignment('right').setNumberFormat('0.0%');

  // Crisp outer borders separating the 3 side-by-side ranking tables
  sheet.getRange(8, 4, maxRows + 2, 4).setBorder(true, true, true, true, null, null, '#CE1126', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  sheet.getRange(8, 8, maxRows + 2, 4).setBorder(true, true, true, true, null, null, '#1E3A8A', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  sheet.getRange(8, 12, maxRows + 2, 4).setBorder(true, true, true, true, null, null, '#047857', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
}
