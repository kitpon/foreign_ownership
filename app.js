// Global State variables
let dbData = null;
let dateIndices = null;
let charts = {};
let activePeriod = 'max';
let activeComparePeriod = 'max';
let stocksLoaded = false;
let stocksLoadFailed = false;

// Theme Colors from color_style.txt
const COLOR_VINO = "#760E3A";
const COLOR_DARK_GREY = "#3F4C54";
const COLOR_RED = "#C33B32";
const COLOR_GOLD = "#A89983";
const COLOR_STEEL_GREY = "#DBE0E4";
const COLOR_ORANGE = "#E28743";
const COLOR_MUTED_GREY = "#E2E8F0";

// Page Navigation
document.addEventListener("DOMContentLoaded", () => {
    setupNav();
    loadData();
});

function setupNav() {
    const navs = [
        { btn: "nav-market", view: "view-market", title: "Market Dashboard" },
        { btn: "nav-sectors", view: "view-sectors", title: "Sector Performance" },
        { btn: "nav-stocks", view: "view-stocks", title: "Individual Stocks" }
    ];

    navs.forEach(n => {
        document.getElementById(n.btn).addEventListener("click", () => {
            // Update nav active classes
            navs.forEach(other => {
                document.getElementById(other.btn).classList.remove("active-nav");
                document.getElementById(other.view).classList.add("hidden");
            });
            document.getElementById(n.btn).classList.add("active-nav");
            document.getElementById(n.view).classList.remove("hidden");
            document.getElementById("view-title").innerText = n.title;

            // The Stocks view's data loads separately (and later) than the rest.
            // Show a banner if the user gets here before it's ready.
            if (n.view === "view-stocks" && !stocksLoaded) {
                showStocksLoadingBanner(stocksLoadFailed);
            }

            // Re-render views on switch to ensure chart responsiveness
            triggerResize();
        });
    });
}

function triggerResize() {
    window.dispatchEvent(new Event('resize'));
}

// Data loading and initialization
async function loadData() {
    try {
        const response = await fetch("data/summary.json");
        if (!response.ok) {
            throw new Error(`HTTP error ${response.status} (${response.statusText})`);
        }
        const summary = await response.json();
        dbData = { ...summary, stocks: {} };

        // Hide loading screen
        document.getElementById("loading-overlay").classList.add("opacity-0");
        setTimeout(() => {
            document.getElementById("loading-overlay").classList.add("hidden");
        }, 300);

        // Map date strings to indices
        dateIndices = getHistoricalDateIndices(dbData.dates);

        // Set Header Latest Date and Sidebar Data Range
        const latestDate = dbData.dates[dateIndices.latest];
        const earliestDate = dbData.dates[0];
        document.getElementById("header-latest-date").innerText = latestDate;
        document.getElementById("sidebar-db-range").innerText = `${earliestDate.split('/')[2]} - ${latestDate.split('/')[2]}`;

        // Populate sliders
        const totalDates = dbData.dates.length;
        const sliderHist = document.getElementById("slider-market-hist");
        sliderHist.min = 0;
        sliderHist.max = totalDates - 1;
        sliderHist.value = totalDates - 1;
        document.getElementById("slider-start-label").innerText = earliestDate;
        document.getElementById("slider-end-label").innerText = latestDate;

        const sliderHeat = document.getElementById("slider-heatmap");
        sliderHeat.min = 0;
        sliderHeat.max = totalDates - 12; // Allow showing at least a 12-month window
        sliderHeat.value = totalDates - 12;
        document.getElementById("slider-heatmap-start-label").innerText = earliestDate;
        document.getElementById("slider-heatmap-end-label").innerText = latestDate;

        // Initialize Market dashboard (only needs dbData.aggregated/dates)
        initMarketView();

        // Initialize Sectors dashboard (only needs dbData.aggregated/dates/sectors)
        initSectorsView();

        // The Individual Stocks view needs the much larger per-stock history file.
        // Fetch it in the background so it doesn't block the first two views.
        loadStocksData();

    } catch (e) {
        console.error("Failed to load dashboard summary JSON:", e);
        // Render error visually in the overlay so the user is not stuck on a loading spinner
        const overlay = document.getElementById("loading-overlay");
        if (overlay) {
            overlay.innerHTML = `
                <div class="max-w-xl p-8 bg-white border border-red-200 rounded-2xl shadow-xl text-center space-y-4 mx-4">
                    <i class="fa-solid fa-triangle-exclamation text-5xl text-redaccent"></i>
                    <h3 class="text-xl font-bold text-gray-800">Error Loading Stock Database</h3>
                    <p class="text-sm text-gray-600 font-medium">${e.message}</p>
                    <div class="text-left bg-gray-50 p-4 rounded-xl border border-gray-200 overflow-auto max-h-60">
                        <p class="text-xs text-gray-500 font-mono whitespace-pre-wrap">${e.stack}</p>
                    </div>
                    <button onclick="location.reload()" class="px-6 py-2.5 bg-vino text-white text-sm font-semibold rounded-xl hover:bg-vino/90 transition-all duration-200 shadow-md">
                        <i class="fa-solid fa-rotate mr-2"></i>Retry Reload
                    </button>
                </div>
            `;
        }
        alert("Error loading stock database: " + e.message + "\n\nCheck F12 Developer Console for details.");
    }
}

// Fetches the large per-stock history file separately, after the summary data
// has already rendered the Market and Sector views.
async function loadStocksData() {
    try {
        const response = await fetch("data/stocks.json");
        if (!response.ok) {
            throw new Error(`HTTP error ${response.status} (${response.statusText})`);
        }
        const stocksJson = await response.json();
        dbData.stocks = stocksJson.stocks;
        stocksLoaded = true;

        hideStocksLoadingBanner();
        initStocksView();
    } catch (e) {
        console.error("Failed to load per-stock history JSON:", e);
        stocksLoadFailed = true;
        showStocksLoadingBanner(true);
    }
}

function showStocksLoadingBanner(isError = false) {
    const banner = document.getElementById("stocks-loading-banner");
    if (!banner) return;
    banner.classList.remove("hidden");
    if (isError) {
        banner.innerHTML = `<i class="fa-solid fa-triangle-exclamation mr-2 text-redaccent"></i>Failed to load individual stock data. <button onclick="location.reload()" class="underline font-bold ml-1">Retry</button>`;
    }
}

function hideStocksLoadingBanner() {
    const banner = document.getElementById("stocks-loading-banner");
    if (banner) banner.classList.add("hidden");
}

// Resolve Date boundaries for YTD, Last Quarter, QTD, and MTD
function getHistoricalDateIndices(dates) {
    const parsedDates = dates.map(d => {
        const p = d.split('/');
        return {
            str: d,
            date: new Date(parseInt(p[2]), parseInt(p[1]) - 1, parseInt(p[0]))
        };
    });
    
    const latestIdx = dates.length - 1;
    const latestDate = parsedDates[latestIdx].date;
    const latestYear = latestDate.getFullYear();
    const latestMonth = latestDate.getMonth(); // 0-indexed
    
    // MTD Start: last day of previous month of the latest date
    const targetMtdDate = new Date(latestYear, latestMonth, 0); 
    const mtdStartIdx = findClosestBefore(parsedDates, targetMtdDate);
    
    // QTD Start: last day of previous quarter
    let targetQtdDate;
    if (latestMonth >= 9) { // Q4
        targetQtdDate = new Date(latestYear, 9, 0); // End of Sept (Sept 30)
    } else if (latestMonth >= 6) { // Q3
        targetQtdDate = new Date(latestYear, 6, 0); // End of June (June 30)
    } else if (latestMonth >= 3) { // Q2
        targetQtdDate = new Date(latestYear, 3, 0); // End of March (March 31)
    } else { // Q1
        targetQtdDate = new Date(latestYear - 1, 12, 0); // End of Dec (Dec 31 of prev year)
    }
    const qtdStartIdx = findClosestBefore(parsedDates, targetQtdDate);
    
    // YTD Start: Dec 31 of previous year
    const targetYtdDate = new Date(latestYear - 1, 12, 0); 
    const ytdStartIdx = findClosestBefore(parsedDates, targetYtdDate);
    
    // Last Quarter (LQ): from end of Q-2 to end of Q-1 (which is targetQtdDate)
    let targetLqStartDate;
    if (latestMonth >= 9) { // Q4 -> LQ is Q3 (Jul-Sep), start is end of Q2 (Jun 30)
        targetLqStartDate = new Date(latestYear, 6, 0);
    } else if (latestMonth >= 6) { // Q3 -> LQ is Q2, start is end of Q1 (Mar 31)
        targetLqStartDate = new Date(latestYear, 3, 0);
    } else if (latestMonth >= 3) { // Q2 -> LQ is Q1, start is end of Q4 of prev year (Dec 31)
        targetLqStartDate = new Date(latestYear - 1, 12, 0);
    } else { // Q1 -> LQ is Q4 of prev year, start is end of Q3 of prev year (Sep 30)
        targetLqStartDate = new Date(latestYear - 1, 9, 0);
    }
    const lqStartIdx = findClosestBefore(parsedDates, targetLqStartDate);
    
    return {
        latest: latestIdx,
        mtd: mtdStartIdx,
        qtd: qtdStartIdx,
        ytd: ytdStartIdx,
        lqStart: lqStartIdx,
        lqEnd: qtdStartIdx
    };
}

function findClosestBefore(parsedDates, targetDate) {
    let closestIdx = 0;
    let minDiff = Infinity;
    for (let i = 0; i < parsedDates.length; i++) {
        const diff = targetDate - parsedDates[i].date;
        if (diff >= 0 && diff < minDiff) {
            minDiff = diff;
            closestIdx = i;
        }
    }
    return closestIdx;
}

// Slice dates list based on selected time window period
function getPeriodSliceIndices(dates, period) {
    const end = dates.length - 1;
    if (period === 'max') return { start: 0, end };
    
    // Determine target months back
    let monthsBack = 12;
    if (period === '3y') monthsBack = 36;
    else if (period === '5y') monthsBack = 60;
    else if (period === '10y') monthsBack = 120;
    
    const start = Math.max(0, end - monthsBack);
    return { start, end };
}

// ==========================================
// MARKET VIEW IMPLEMENTATION
// ==========================================
function initMarketView() {
    updateSummaryCards(dateIndices.latest);
    
    // Initialize standard SET line chart
    const marketCtx = document.getElementById("chart-market-trend").getContext("2d");
    charts.marketTrend = new Chart(marketCtx, getTrendChartConfig("SET_Foreign_Ownership_Pct", "SET_Foreign_Board_Holding_Pct", "SET_Foreign_Holding_Pct"));
    updateTrendChart(charts.marketTrend, 'max');

    // Initialize ex-DELTA SET line chart
    const marketExCtx = document.getElementById("chart-market-trend-ex-delta").getContext("2d");
    charts.marketTrendEx = new Chart(marketExCtx, getTrendChartConfig("SET_Foreign_Ownership_Pct_Ex_DELTA", "SET_Foreign_Board_Holding_Pct_Ex_DELTA", "SET_Foreign_Board_Holding_Pct_Ex_DELTA")); // Fallback if no specific ex-DELTA
    updateTrendChart(charts.marketTrendEx, 'max', true);

    // Timeline period button clicks
    document.querySelectorAll("#view-market .btn-period").forEach(btn => {
        btn.addEventListener("click", (e) => {
            const container = e.target.closest(".bg-white");
            const isExDelta = container.querySelector("h3").innerText.includes("Ex-DELTA");
            
            // Toggle active-tab style on buttons in this container only
            container.querySelectorAll(".btn-period").forEach(b => b.classList.remove("active-tab"));
            e.target.classList.add("active-tab");
            
            const selectedPeriod = e.target.getAttribute("data-period");
            if (isExDelta) {
                updateTrendChart(charts.marketTrendEx, selectedPeriod, true);
            } else {
                updateTrendChart(charts.marketTrend, selectedPeriod);
            }
        });
    });

    // Initialize Stacked Histogram
    const histCtx = document.getElementById("chart-market-hist").getContext("2d");
    charts.marketHist = new Chart(histCtx, getHistChartConfig());
    updateStackedHistogram(dateIndices.latest);

    // Slider listener
    document.getElementById("slider-market-hist").addEventListener("input", (e) => {
        const selectedIndex = parseInt(e.target.value);
        updateStackedHistogram(selectedIndex);
    });

    // Initialize top sectors inflows/outflows
    updateSectorLeaderboard('YTD');
    document.querySelectorAll(".btn-sector-period").forEach(btn => {
        btn.addEventListener("click", (e) => {
            document.querySelectorAll(".btn-sector-period").forEach(b => b.classList.remove("active-tab"));
            e.target.classList.add("active-tab");
            const p = e.target.getAttribute("data-period");
            updateSectorLeaderboard(p);
        });
    });
}

function updateSummaryCards(idx) {
    const rec = dbData.aggregated[idx];
    document.getElementById("card-total-ownership").innerText = `${rec.SET_Foreign_Ownership_Pct.toFixed(2)}%`;
    document.getElementById("card-board-ownership").innerText = `${rec.SET_Foreign_Board_Holding_Pct.toFixed(2)}%`;
    document.getElementById("card-nvdr-ownership").innerText = `${rec.SET_NVDR_Holding_Pct.toFixed(2)}%`;
}

function getTrendChartConfig(yTotalCol, yBoardCol, yNvdrCol) {
    return {
        type: 'line',
        data: {
            labels: [],
            datasets: [
                {
                    label: 'Combined Ownership',
                    data: [],
                    borderColor: COLOR_VINO,
                    borderWidth: 2.8,
                    pointRadius: 0,
                    pointHoverRadius: 5,
                    fill: false,
                    tension: 0.1
                },
                {
                    label: 'Direct Board',
                    data: [],
                    borderColor: COLOR_DARK_GREY,
                    borderWidth: 1.8,
                    borderDash: [5, 5],
                    pointRadius: 0,
                    pointHoverRadius: 5,
                    fill: false,
                    tension: 0.1
                },
                {
                    label: 'NVDR Outstanding',
                    data: [],
                    borderColor: COLOR_RED,
                    borderWidth: 1.8,
                    borderDash: [2, 3],
                    pointRadius: 0,
                    pointHoverRadius: 5,
                    fill: false,
                    tension: 0.1
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                    labels: { boxWidth: 30, font: { size: 11 } }
                },
                tooltip: {
                    mode: 'index',
                    intersect: false,
                    callbacks: {
                        label: function(context) {
                            return `${context.dataset.label}: ${context.raw.toFixed(2)}%`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false }
                },
                y: {
                    min: 0,
                    ticks: { callback: value => `${value}%` },
                    grid: { color: '#F0F2F4' }
                }
            }
        }
    };
}

function updateTrendChart(chart, period, isExDelta = false) {
    const slice = getPeriodSliceIndices(dbData.dates, period);
    const slicedDates = dbData.dates.slice(slice.start, slice.end + 1);
    
    // Map dates to year labels to keep axis clean
    const labels = slicedDates.map(d => {
        const p = d.split('/');
        return `${p[1]}/${p[2].substring(2)}`;
    });

    const totalKey = isExDelta ? "SET_Foreign_Ownership_Pct_Ex_DELTA" : "SET_Foreign_Ownership_Pct";
    const boardKey = isExDelta ? "SET_Foreign_Board_Holding_Pct_Ex_DELTA" : "SET_Foreign_Board_Holding_Pct";
    const nvdrKey = isExDelta ? "SET_NVDR_Holding_Pct_Ex_DELTA" : "SET_NVDR_Holding_Pct";

    const totalData = [];
    const boardData = [];
    const nvdrData = [];

    for (let i = slice.start; i <= slice.end; i++) {
        const rec = dbData.aggregated[i];
        totalData.push(rec[totalKey] || 0.0);
        boardData.push(rec[boardKey] || 0.0);
        nvdrData.push(rec[nvdrKey] || 0.0);
    }

    chart.data.labels = labels;
    chart.data.datasets[0].data = totalData;
    chart.data.datasets[1].data = boardData;
    chart.data.datasets[2].data = nvdrData;
    
    // Adjust y limits dynamically
    const maxVal = Math.max(...totalData) * 1.15;
    chart.options.scales.y.max = Math.ceil(Math.max(maxVal, 40));

    chart.update();
}

function getHistChartConfig() {
    return {
        type: 'bar',
        data: {
            labels: [],
            datasets: [
                {
                    label: 'Direct Board Holdings',
                    data: [],
                    backgroundColor: COLOR_DARK_GREY,
                    barPercentage: 0.8,
                    categoryPercentage: 0.8
                },
                {
                    label: 'NVDR Holdings',
                    data: [],
                    backgroundColor: COLOR_RED,
                    barPercentage: 0.8,
                    categoryPercentage: 0.8
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'top', labels: { boxWidth: 15 } },
                tooltip: {
                    mode: 'index',
                    intersect: false,
                    callbacks: {
                        label: function(context) {
                            return `${context.dataset.label}: ${context.raw.toFixed(2)}%`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    stacked: true,
                    grid: { display: false },
                    ticks: { font: { size: 10 } }
                },
                y: {
                    stacked: true,
                    ticks: { callback: value => `${value}%` },
                    grid: { color: '#F0F2F4' }
                }
            }
        }
    };
}

function updateStackedHistogram(idx) {
    const dateStr = dbData.dates[idx];
    document.getElementById("label-hist-date").innerText = dateStr;

    const rec = dbData.aggregated[idx];
    
    // Find all sectors
    const sectors = Object.keys(dbData.sectors).sort();
    
    const boardData = [];
    const nvdrData = [];
    const labels = [];
    
    sectors.forEach(sec => {
        // Exclude mai sectors to keep chart clean and focus on SET
        if (!sec.includes("(mai)")) {
            const boardKey = `Sector_${sec}_Foreign_Board_Holding_Pct`;
            const nvdrKey = `Sector_${sec}_NVDR_Holding_Pct`;
            
            // Skip if this sector doesn't exist in the data for this month
            if (rec[boardKey] !== undefined) {
                boardData.push(rec[boardKey]);
                nvdrData.push(rec[nvdrKey]);
                labels.push(sec);
            }
        }
    });
    
    charts.marketHist.data.labels = labels;
    charts.marketHist.data.datasets[0].data = boardData;
    charts.marketHist.data.datasets[1].data = nvdrData;
    charts.marketHist.update();
}

function updateSectorLeaderboard(period) {
    const indices = getIndicesForPeriod(period);
    const startRec = dbData.aggregated[indices.start];
    const endRec = dbData.aggregated[indices.end];
    
    const sectors = Object.keys(dbData.sectors);
    const shifts = [];
    
    sectors.forEach(sec => {
        const key = `Sector_${sec}_Foreign_Ownership_Pct`;
        if (startRec[key] !== undefined && endRec[key] !== undefined) {
            const change = endRec[key] - startRec[key];
            shifts.push({ sector: sec, change });
        }
    });
    
    // Sort
    const inflows = [...shifts].sort((a, b) => b.change - a.change).slice(0, 10);
    const outflows = [...shifts].sort((a, b) => a.change - b.change).slice(0, 10);
    
    const inflowsUl = document.getElementById("list-sector-inflows");
    inflowsUl.innerHTML = "";
    inflows.forEach(item => {
        if (item.change > 0) {
            inflowsUl.innerHTML += `
                <li class="flex items-center justify-between p-2 bg-green-50/50 rounded-lg">
                    <span class="font-semibold text-gray-700">${item.sector}</span>
                    <span class="font-bold text-green-600">+${item.change.toFixed(2)}%</span>
                </li>`;
        }
    });
    
    const outflowsUl = document.getElementById("list-sector-outflows");
    outflowsUl.innerHTML = "";
    outflows.forEach(item => {
        if (item.change < 0) {
            outflowsUl.innerHTML += `
                <li class="flex items-center justify-between p-2 bg-red-50/50 rounded-lg">
                    <span class="font-semibold text-gray-700">${item.sector}</span>
                    <span class="font-bold text-redaccent">${item.change.toFixed(2)}%</span>
                </li>`;
        }
    });
}

function getIndicesForPeriod(period) {
    switch (period) {
        case 'MTD':
            return { start: dateIndices.mtd, end: dateIndices.latest };
        case 'QTD':
            return { start: dateIndices.qtd, end: dateIndices.latest };
        case 'LQ':
            return { start: dateIndices.lqStart, end: dateIndices.lqEnd };
        case 'YTD':
        default:
            return { start: dateIndices.ytd, end: dateIndices.latest };
    }
}

// ==========================================
// SECTOR VIEW IMPLEMENTATION
// ==========================================
function initSectorsView() {
    // 1. Build sector checklists
    buildSectorChecklist("checklist-sector-compare-left", "left");
    buildSectorChecklist("checklist-sector-compare-right", "right");
    
    // Initialize Comparison Charts
    const leftCtx = document.getElementById("chart-sector-compare-left").getContext("2d");
    charts.sectorLeft = new Chart(leftCtx, getSectorCompareConfig());
    
    const rightCtx = document.getElementById("chart-sector-compare-right").getContext("2d");
    charts.sectorRight = new Chart(rightCtx, getSectorCompareConfig());
    
    // Check first 3 sectors on left, next 3 on right as default
    const leftChecks = document.querySelectorAll("#checklist-sector-compare-left input");
    for (let i = 0; i < Math.min(leftChecks.length, 3); i++) leftChecks[i].checked = true;
    
    const rightChecks = document.querySelectorAll("#checklist-sector-compare-right input");
    for (let i = 3; i < Math.min(rightChecks.length, 6); i++) rightChecks[i].checked = true;
    
    updateSectorComparison("left");
    updateSectorComparison("right");

    // Heatmap table initial render
    const sliderHeat = document.getElementById("slider-heatmap");
    updateHeatmapTable(parseInt(sliderHeat.value));
    
    sliderHeat.addEventListener("input", (e) => {
        updateHeatmapTable(parseInt(e.target.value));
    });

    // CSV export click
    document.getElementById("btn-export-sectors-csv").addEventListener("click", () => {
        exportHeatmapToCSV();
    });
}

function buildSectorChecklist(containerId, side) {
    const div = document.getElementById(containerId);
    div.innerHTML = "";
    
    const sectors = Object.keys(dbData.sectors).sort();
    sectors.forEach((sec, idx) => {
        const id = `chk-sec-${side}-${idx}`;
        div.innerHTML += `
            <label class="flex items-center space-x-2 py-1 cursor-pointer hover:bg-gray-100 px-2 rounded-lg">
                <input type="checkbox" id="${id}" class="rounded text-vino accent-vino" value="${sec}" onchange="updateSectorComparison('${side}')">
                <span class="text-gray-700 truncate">${sec}</span>
            </label>`;
    });
}

function getSectorCompareConfig() {
    return {
        type: 'line',
        data: { labels: [], datasets: [] },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'top', labels: { boxWidth: 15, font: { size: 10 } } },
                tooltip: {
                    mode: 'index',
                    intersect: false,
                    callbacks: {
                        label: function(context) {
                            return `${context.dataset.label}: ${context.raw.toFixed(2)}%`;
                        }
                    }
                }
            },
            scales: {
                x: { grid: { display: false } },
                y: {
                    min: 0,
                    ticks: { callback: value => `${value}%` },
                    grid: { color: '#F0F2F4' }
                }
            }
        }
    };
}

function updateSectorComparison(side) {
    const chart = side === 'left' ? charts.sectorLeft : charts.sectorRight;
    const checks = document.querySelectorAll(`#checklist-sector-compare-${side} input:checked`);
    
    const labels = dbData.dates.map(d => {
        const p = d.split('/');
        return `${p[1]}/${p[2].substring(2)}`;
    });
    
    const datasets = [];
    const colors = [COLOR_VINO, COLOR_DARK_GREY, COLOR_RED, COLOR_GOLD, COLOR_ORANGE, COLOR_STEEL_GREY, "#4A90E2", "#50E3C2", "#F5A623", "#BD10E0"];
    
    checks.forEach((chk, cIdx) => {
        const sec = chk.value;
        const key = `Sector_${sec}_Foreign_Ownership_Pct`;
        
        const data = [];
        for (let i = 0; i < dbData.dates.length; i++) {
            const rec = dbData.aggregated[i];
            data.push(rec[key] || 0.0);
        }
        
        datasets.push({
            label: sec,
            data: data,
            borderColor: colors[cIdx % colors.length],
            borderWidth: 2.0,
            pointRadius: 0,
            pointHoverRadius: 4,
            fill: false,
            tension: 0.1
        });
    });
    
    chart.data.labels = labels;
    chart.data.datasets = datasets;
    
    // Adjust y limits dynamically
    if (datasets.length > 0) {
        let maxVal = 0;
        datasets.forEach(d => {
            const m = Math.max(...d.data);
            if (m > maxVal) maxVal = m;
        });
        chart.options.scales.y.max = Math.ceil(Math.max(maxVal * 1.15, 30));
    }
    
    chart.update();
}

function updateHeatmapTable(startIdx) {
    const table = document.getElementById("table-heatmap");
    table.innerHTML = "";
    
    // We will show a 12-month window starting from startIdx
    const endIdx = Math.min(dbData.dates.length - 1, startIdx + 11);
    const monthsToShow = [];
    for (let i = startIdx; i <= endIdx; i++) {
        monthsToShow.push({
            label: dbData.dates[i].split('/').slice(1).join('-'), // "MM-YYYY"
            idx: i
        });
    }
    
    // 1. Build Header row
    let headerHtml = "<thead><tr class='bg-gray-100 text-gray-600 font-bold border-b border-gray-200'><th class='p-3 text-left w-48'>Sector / Subsector</th>";
    monthsToShow.forEach(m => {
        headerHtml += `<th class='p-2'>${m.label}</th>`;
    });
    headerHtml += "</tr></thead><tbody>";
    
    // 2. Build Rows for each sector
    const sectors = Object.keys(dbData.sectors).sort();
    let rowsHtml = "";
    
    sectors.forEach(sec => {
        rowsHtml += `<tr class='border-b border-gray-100 hover:bg-gray-50'><td class='p-2.5 font-semibold text-gray-700 text-left border-r border-gray-100'>${sec}</td>`;
        
        const key = `Sector_${sec}_Foreign_Ownership_Pct`;
        monthsToShow.forEach(m => {
            const rec = dbData.aggregated[m.idx];
            const val = rec[key];
            if (val === undefined || pdIsNa(val)) {
                rowsHtml += `<td class='p-2 text-gray-400'>-</td>`;
            } else {
                // Color mapping: generate Vino green-to-red accent color scale
                const bgStyle = getHeatmapColorStyle(val);
                rowsHtml += `<td class='p-2 font-medium' style='${bgStyle}'>${val.toFixed(2)}%</td>`;
            }
        });
        rowsHtml += "</tr>";
    });
    
    // 3. Add SET Index row (bold)
    rowsHtml += `<tr class='border-b-2 border-gray-300 bg-vino/5'><td class='p-3 font-bold text-vino text-left border-r border-gray-100'>SET Index</td>`;
    monthsToShow.forEach(m => {
        const val = dbData.aggregated[m.idx].SET_Foreign_Ownership_Pct;
        const bgStyle = getHeatmapColorStyle(val);
        rowsHtml += `<td class='p-2 font-bold text-vino' style='${bgStyle}'>${val.toFixed(2)}%</td>`;
    });
    rowsHtml += "</tr>";

    // 4. Add SET Index ex. DELTA row
    rowsHtml += `<tr class='bg-darkgrey/5'><td class='p-3 font-bold text-darkgrey text-left border-r border-gray-100'>SET Index ex. DELTA</td>`;
    monthsToShow.forEach(m => {
        const val = dbData.aggregated[m.idx].SET_Foreign_Ownership_Pct_Ex_DELTA;
        const bgStyle = getHeatmapColorStyle(val);
        rowsHtml += `<td class='p-2 font-bold text-darkgrey' style='${bgStyle}'>${val.toFixed(2)}%</td>`;
    });
    rowsHtml += "</tr>";
    
    table.innerHTML = headerHtml + rowsHtml + "</tbody>";
}

function pdIsNa(val) {
    return val === null || val === undefined || isNaN(val);
}

function getHeatmapColorStyle(val) {
    // We will scale from 0% to 50% for color intensity
    const maxScale = 50.0;
    const ratio = Math.min(1.0, val / maxScale);
    
    // Generate light Vino background color
    // Vino is #760E3A (RGB: 118, 14, 58)
    // Blend with white (255, 255, 255) based on ratio
    const r = Math.round(255 - (255 - 118) * ratio);
    const g = Math.round(255 - (255 - 14) * ratio);
    const b = Math.round(255 - (255 - 58) * ratio);
    
    // For text color, if background is dark, use white.
    const textCol = ratio > 0.55 ? '#FFFFFF' : '#1F2937';
    
    return `background-color: rgb(${r}, ${g}, ${b}); color: ${textCol};`;
}

function exportHeatmapToCSV() {
    const csvRows = [];
    const sectors = Object.keys(dbData.sectors).sort();
    
    // Header
    const headers = ["Sector", ...dbData.dates];
    csvRows.push(headers.join(","));
    
    // Rows
    sectors.forEach(sec => {
        const row = [sec];
        const key = `Sector_${sec}_Foreign_Ownership_Pct`;
        for (let i = 0; i < dbData.dates.length; i++) {
            const val = dbData.aggregated[i][key];
            row.push(val !== undefined ? val.toFixed(4) : "");
        }
        csvRows.push(row.map(val => `"${val}"`).join(","));
    });
    
    // SET Row
    const setRow = ["SET Index"];
    for (let i = 0; i < dbData.dates.length; i++) {
        setRow.push(dbData.aggregated[i].SET_Foreign_Ownership_Pct.toFixed(4));
    }
    csvRows.push(setRow.map(val => `"${val}"`).join(","));
    
    // SET Ex DELTA Row
    const setExRow = ["SET Index ex. DELTA"];
    for (let i = 0; i < dbData.dates.length; i++) {
        setExRow.push(dbData.aggregated[i].SET_Foreign_Ownership_Pct_Ex_DELTA.toFixed(4));
    }
    csvRows.push(setExRow.map(val => `"${val}"`).join(","));
    
    const csvContent = "data:text/csv;charset=utf-8," + csvRows.join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "sector_monthly_foreign_ownership.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// ==========================================
// INDIVIDUAL STOCKS VIEW IMPLEMENTATION
// ==========================================
function initStocksView() {
    // 1. Populate sector zoom-in dropdown
    const selectSec = document.getElementById("select-zoom-sector");
    selectSec.innerHTML = "";
    
    const sectors = Object.keys(dbData.sectors).sort();
    sectors.forEach(sec => {
        // Add option
        const opt = document.createElement("option");
        opt.value = sec;
        opt.text = sec;
        selectSec.appendChild(opt);
    });
    
    // 2. Initialize Sector Zoom-In Chart
    const zoomCtx = document.getElementById("chart-sector-zoom").getContext("2d");
    charts.sectorZoom = new Chart(zoomCtx, getSectorCompareConfig());
    
    // Dropdown change listener
    selectSec.addEventListener("change", () => {
        updateSectorZoomChecklist();
    });
    
    // Initialize zoom checklist
    updateSectorZoomChecklist();

    // 3. Initialize Top 10 Stocks
    updateStockLeaderboard('YTD');
    document.querySelectorAll(".btn-stock-period").forEach(btn => {
        btn.addEventListener("click", (e) => {
            document.querySelectorAll(".btn-stock-period").forEach(b => b.classList.remove("active-tab"));
            e.target.classList.add("active-tab");
            const p = e.target.getAttribute("data-period");
            updateStockLeaderboard(p);
        });
    });

    // 4. Initialize 4 Comparator Charts (A, B, C, D)
    initStockComparatorChart("chart-compare-a", "compare-a");
    initStockComparatorChart("chart-compare-b", "compare-b");
    initStockComparatorChart("chart-compare-c", "compare-c");
    initStockComparatorChart("chart-compare-d", "compare-d");
    
    // Period selectors for comparators
    document.querySelectorAll(".btn-compare-period").forEach(btn => {
        btn.addEventListener("click", (e) => {
            document.querySelectorAll(".btn-compare-period").forEach(b => b.classList.remove("active-tab"));
            e.target.classList.add("active-tab");
            activeComparePeriod = e.target.getAttribute("data-period");
            
            // Update all 4 comparators
            updateComparatorChart("compare-a");
            updateComparatorChart("compare-b");
            updateComparatorChart("compare-c");
            updateComparatorChart("compare-d");
        });
    });
}

function updateSectorZoomChecklist() {
    const sec = document.getElementById("select-zoom-sector").value;
    const div = document.getElementById("checklist-zoom-stocks");
    div.innerHTML = "";
    
    const stocks = dbData.sectors[sec] || [];
    stocks.sort();
    
    stocks.forEach((sym, idx) => {
        const id = `chk-zoom-stock-${idx}`;
        div.innerHTML += `
            <label class="flex items-center space-x-2 py-0.5 cursor-pointer hover:bg-gray-100 px-2 rounded">
                <input type="checkbox" id="${id}" class="rounded text-vino accent-vino" value="${sym}" onchange="updateSectorZoomChart()">
                <span class="text-gray-700 font-medium">${sym}</span>
            </label>`;
    });
    
    // Check first 3 stocks as default
    const checks = div.querySelectorAll("input");
    for (let i = 0; i < Math.min(checks.length, 3); i++) {
        checks[i].checked = true;
    }
    
    updateSectorZoomChart();
}

function updateSectorZoomChart() {
    const checks = document.querySelectorAll("#checklist-zoom-stocks input:checked");
    const labels = dbData.dates.map(d => {
        const p = d.split('/');
        return `${p[1]}/${p[2].substring(2)}`;
    });
    
    const datasets = [];
    const colors = [COLOR_VINO, COLOR_DARK_GREY, COLOR_RED, COLOR_GOLD, COLOR_ORANGE, COLOR_STEEL_GREY, "#4A90E2", "#50E3C2", "#F5A623", "#BD10E0"];
    
    checks.forEach((chk, cIdx) => {
        const sym = chk.value;
        const stockData = dbData.stocks[sym];
        if (stockData) {
            datasets.push({
                label: sym,
                data: stockData.total_pct,
                borderColor: colors[cIdx % colors.length],
                borderWidth: 2.0,
                pointRadius: 0,
                pointHoverRadius: 4,
                fill: false,
                tension: 0.1
            });
        }
    });
    
    charts.sectorZoom.data.labels = labels;
    charts.sectorZoom.data.datasets = datasets;
    
    // Adjust y limits dynamically
    if (datasets.length > 0) {
        let maxVal = 0;
        datasets.forEach(d => {
            const m = Math.max(...d.data);
            if (m > maxVal) maxVal = m;
        });
        charts.sectorZoom.options.scales.y.max = Math.ceil(Math.max(maxVal * 1.15, 15));
    }
    
    charts.sectorZoom.update();
}

function updateStockLeaderboard(period) {
    const indices = getIndicesForPeriod(period);
    const stocks = Object.keys(dbData.stocks);
    const shifts = [];
    
    stocks.forEach(sym => {
        const data = dbData.stocks[sym];
        if (data) {
            const startVal = data.total_pct[indices.start];
            const endVal = data.total_pct[indices.end];
            const change = endVal - startVal;
            shifts.push({ symbol: sym, change });
        }
    });
    
    const inflows = [...shifts].sort((a, b) => b.change - a.change).slice(0, 10);
    const outflows = [...shifts].sort((a, b) => a.change - b.change).slice(0, 10);
    
    const inflowsUl = document.getElementById("list-stock-inflows");
    inflowsUl.innerHTML = "";
    inflows.forEach(item => {
        if (item.change > 0) {
            inflowsUl.innerHTML += `
                <li class="flex items-center justify-between p-2 bg-green-50/50 rounded-lg">
                    <span class="font-semibold text-gray-700">${item.symbol}</span>
                    <span class="font-bold text-green-600">+${item.change.toFixed(2)}%</span>
                </li>`;
        }
    });
    
    const outflowsUl = document.getElementById("list-stock-outflows");
    outflowsUl.innerHTML = "";
    outflows.forEach(item => {
        if (item.change < 0) {
            outflowsUl.innerHTML += `
                <li class="flex items-center justify-between p-2 bg-red-50/50 rounded-lg">
                    <span class="font-semibold text-gray-700">${item.symbol}</span>
                    <span class="font-bold text-redaccent">${item.change.toFixed(2)}%</span>
                </li>`;
        }
    });
}

function initStockComparatorChart(canvasId, targetName) {
    const ctx = document.getElementById(canvasId).getContext("2d");
    charts[targetName] = new Chart(ctx, getSectorCompareConfig());
    
    // Populate checklist with all stocks
    const div = document.querySelector(`.checklist-compare-stocks[data-target='${targetName}']`);
    div.innerHTML = "";
    
    const stocks = Object.keys(dbData.stocks).sort();
    const rowsHtml = stocks.map((sym, idx) => {
        const id = `chk-${targetName}-${idx}`;
        return `
            <label class="flex items-center space-x-2 py-0.5 cursor-pointer hover:bg-gray-100 px-1 rounded truncate stock-row" data-symbol="${sym}">
                <input type="checkbox" id="${id}" class="rounded text-vino accent-vino" value="${sym}" onchange="updateComparatorChart('${targetName}')">
                <span class="text-gray-700">${sym}</span>
            </label>`;
    });
    div.innerHTML = rowsHtml.join("");

    // Default checklist checks
    const checks = div.querySelectorAll("input");
    if (targetName === 'compare-a' && checks.length > 0) checks[0].checked = true; // KBANK or BBL
    if (targetName === 'compare-b' && checks.length > 1) checks[1].checked = true;
    if (targetName === 'compare-c' && checks.length > 2) checks[2].checked = true;
    if (targetName === 'compare-d' && checks.length > 3) checks[3].checked = true;
    
    updateComparatorChart(targetName);

    // Search input listener
    const search = document.querySelector(`.search-compare-stocks[data-target='${targetName}']`);
    search.addEventListener("input", (e) => {
        const q = e.target.value.toUpperCase();
        div.querySelectorAll(".stock-row").forEach(row => {
            const sym = row.getAttribute("data-symbol");
            if (sym.includes(q)) {
                row.classList.remove("hidden");
            } else {
                row.classList.add("hidden");
            }
        });
    });
}

function updateComparatorChart(targetName) {
    const chart = charts[targetName];
    const checks = document.querySelectorAll(`.checklist-compare-stocks[data-target='${targetName}'] input:checked`);
    
    const slice = getPeriodSliceIndices(dbData.dates, activeComparePeriod);
    const slicedDates = dbData.dates.slice(slice.start, slice.end + 1);
    
    const labels = slicedDates.map(d => {
        const p = d.split('/');
        return `${p[1]}/${p[2].substring(2)}`;
    });
    
    const datasets = [];
    const colors = [COLOR_VINO, COLOR_DARK_GREY, COLOR_RED, COLOR_GOLD, COLOR_ORANGE, COLOR_STEEL_GREY, "#4A90E2", "#50E3C2", "#F5A623", "#BD10E0"];
    
    checks.forEach((chk, cIdx) => {
        const sym = chk.value;
        const stockData = dbData.stocks[sym];
        if (stockData) {
            const slicedData = stockData.total_pct.slice(slice.start, slice.end + 1);
            datasets.push({
                label: sym,
                data: slicedData,
                borderColor: colors[cIdx % colors.length],
                borderWidth: 2.0,
                pointRadius: 0,
                pointHoverRadius: 4,
                fill: false,
                tension: 0.1
            });
        }
    });
    
    chart.data.labels = labels;
    chart.data.datasets = datasets;
    
    // Adjust y limits dynamically
    if (datasets.length > 0) {
        let maxVal = 0;
        datasets.forEach(d => {
            const m = Math.max(...d.data);
            if (m > maxVal) maxVal = m;
        });
        chart.options.scales.y.max = Math.ceil(Math.max(maxVal * 1.15, 10));
    }
    
    chart.update();
}
