/**
 * Project109T Token Viewer - All-in-One JavaScript
 * Token: B7aNmmvPANVuqKgnEMAJzY6sUB6pcebZCxWUqzvApump (NINJA)
 * Network: Solana Mainnet
 */

// ========== CONFIGURATION ==========
const CONFIG = {
    TOKEN_MINT: "B7aNmmvPANVuqKgnEMAJzY6sUB6pcebZCxWUqzvApump",
    TOKEN_PROGRAM_ID: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    METADATA_PROGRAM_ID: "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s",
    JUPITER_PRICE_API: "https://quote-api.jup.ag/v6/price",
    RPC_URLS: [
        "https://mainnet.helius-rpc.com/?api-key=70da5c4d-b87b-4842-bfd5-a9977e4aed1c",
        "https://api.mainnet-beta.solana.com",
        "https://rpc.ankr.com/solana"
    ],
    REFRESH_INTERVAL: 45000, // 45 seconds
    HOLDERS_TIMEOUT: 30000, // 30 seconds
    MAX_HOLDERS_DISPLAY: 100
};

// ========== STATE MANAGEMENT ==========
const state = {
    connection: null,
    solanaWeb3: null,
    splToken: null,
    currentDecimals: 0,
    totalSupplyNum: 0,
    allHolders: [],
    sortField: 'amount',
    sortDirection: 'desc',
    isLoading: false,
    lastRefresh: null,
    isFullList: true
};

// ========== DOM ELEMENTS ==========
const elements = {
    tokenName: document.getElementById('tokenName'),
    tokenSymbol: document.getElementById('tokenSymbol'),
    tokenDecimals: document.getElementById('tokenDecimals'),
    tokenSupply: document.getElementById('tokenSupply'),
    mintAuthority: document.getElementById('mintAuthority'),
    freezeAuthority: document.getElementById('freezeAuthority'),
    metadataUri: document.getElementById('metadataUri'),
    holderContainer: document.getElementById('holderResultsContainer'),
    holderLoading: document.getElementById('holderLoadingMsg'),
    sortControls: document.getElementById('holderSortControls'),
    pricePreview: document.getElementById('pricePreview'),
    statusDot: document.getElementById('statusDot'),
    holderCount: document.getElementById('holderCount'),
    refreshInfo: document.getElementById('refreshInfo')
};

// ========== UTILITY FUNCTIONS ==========
function shortAddress(addr) {
    return addr.slice(0, 5) + '…' + addr.slice(-4);
}

function formatNumber(num, decimals = 0) {
    return num.toLocaleString(undefined, { maximumFractionDigits: decimals });
}

function setStatus(type) {
    if (elements.statusDot) {
        elements.statusDot.className = 'status-dot ' + type;
    }
}

function showError(message, container = elements.holderContainer) {
    if (container) {
        container.innerHTML = `<div class="error-message">⚠️ ${message}</div>`;
    }
}

function showLoading(show = true) {
    if (elements.holderLoading) {
        elements.holderLoading.style.display = show ? 'flex' : 'none';
    }
    state.isLoading = show;
}

// ========== LIBRARY LOADER ==========
async function loadScript(src) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
    });
}

async function loadSolanaLibraries() {
    const CDNS = [
        {
            web3: "https://unpkg.com/@solana/web3.js@latest/lib/index.iife.min.js",
            spl: "https://unpkg.com/@solana/spl-token@latest/lib/index.iife.min.js"
        },
        {
            web3: "https://cdn.jsdelivr.net/npm/@solana/web3.js@latest/lib/index.iife.min.js",
            spl: "https://cdn.jsdelivr.net/npm/@solana/spl-token@latest/lib/index.iife.min.js"
        }
    ];

    for (const cdn of CDNS) {
        try {
            console.log(`Attempting to load from ${cdn.web3}`);
            await loadScript(cdn.web3);
            await loadScript(cdn.spl);
            
            if (window.solanaWeb3 && window.splToken) {
                console.log("✅ Libraries loaded successfully");
                state.solanaWeb3 = window.solanaWeb3;
                state.splToken = window.splToken;
                return { solanaWeb3: window.solanaWeb3, splToken: window.splToken };
            }
        } catch (e) {
            console.warn(`CDN failed: ${cdn.web3}`, e);
        }
    }
    
    throw new Error("Could not load Solana libraries from any CDN. Check your internet connection or disable ad-blocker.");
}

// ========== RPC CONNECTION ==========
async function createConnection() {
    for (const rpcUrl of CONFIG.RPC_URLS) {
        try {
            const connection = new state.solanaWeb3.Connection(rpcUrl, 'confirmed');
            // Test connection
            await connection.getBlockHeight();
            console.log(`✅ Connected to RPC: ${rpcUrl}`);
            state.connection = connection;
            return connection;
        } catch (e) {
            console.warn(`RPC failed: ${rpcUrl}`, e);
        }
    }
    
    throw new Error("Could not connect to any Solana RPC endpoint. Please check your internet connection.");
}

// ========== METADATA FETCHING ==========
async function fetchMetadata(mintPubkey) {
    try {
        const METADATA_PROGRAM_ID = new state.solanaWeb3.PublicKey(CONFIG.METADATA_PROGRAM_ID);
        const [pda] = state.solanaWeb3.PublicKey.findProgramAddressSync(
            [
                Buffer.from("metadata"),
                METADATA_PROGRAM_ID.toBuffer(),
                mintPubkey.toBuffer()
            ],
            METADATA_PROGRAM_ID
        );

        const info = await state.connection.getAccountInfo(pda);
        if (!info) return { name: '—', symbol: '—', uri: '—' };

        const data = info.data;
        let off = 1 + 32 + 32; // Skip discriminator + update auth + mint
        
        const nLen = data[off++];
        const name = data.slice(off, off + nLen).toString('utf8').replace(/\x00/g, '');
        off += nLen;
        
        const sLen = data[off++];
        const symbol = data.slice(off, off + sLen).toString('utf8').replace(/\x00/g, '');
        off += sLen;
        
        const uLen = data[off++];
        const uri = data.slice(off, off + uLen).toString('utf8').replace(/\x00/g, '');
        
        return { name: name || '—', symbol: symbol || '—', uri: uri || '—' };
    } catch (e) {
        console.warn('Metadata fetch failed:', e);
        return { name: '—', symbol: '—', uri: '—' };
    }
}

// ========== PRICE FETCHING ==========
async function fetchPrice() {
    try {
        const response = await fetch(`${CONFIG.JUPITER_PRICE_API}?ids=${CONFIG.TOKEN_MINT}`);
        const data = await response.json();
        
        if (data.data?.[CONFIG.TOKEN_MINT]?.price) {
            const price = parseFloat(data.data[CONFIG.TOKEN_MINT].price);
            return `💰 $${price.toFixed(6)}`;
        }
        return '';
    } catch (e) {
        console.warn('Price fetch failed:', e);
        return '';
    }
}

// ========== HOLDERS FETCHING ==========
async function fetchHoldersWithOptimization() {
    const TOKEN_PROGRAM_ID = new state.solanaWeb3.PublicKey(CONFIG.TOKEN_PROGRAM_ID);
    
    try {
        // Optimized query with dataSlice to reduce data transfer
        const accounts = await state.connection.getProgramAccounts(TOKEN_PROGRAM_ID, {
            filters: [
                { dataSize: 165 },
                { memcmp: { offset: 0, bytes: CONFIG.TOKEN_MINT } }
            ],
            dataSlice: { 
                offset: 32,  // Skip mint (32 bytes) to get owner (32 bytes) + amount (8 bytes)
                length: 40   // 32 (owner) + 8 (amount) = 40 bytes
            },
            commitment: 'confirmed'
        });

        const holderMap = new Map();
        
        for (const { account } of accounts) {
            const data = account.data;
            const owner = new state.solanaWeb3.PublicKey(data.slice(0, 32)).toBase58();
            const amount = Number(data.readBigUInt64LE(32)) / Math.pow(10, state.currentDecimals);
            
            if (amount <= 0) continue;
            
            holderMap.set(owner, (holderMap.get(owner) || 0) + amount);
        }

        let holders = Array.from(holderMap.entries()).map(([owner, amount]) => ({ 
            owner, 
            amount 
        }));
        
        holders.sort((a, b) => b.amount - a.amount);
        
        const totalHolders = holders.length;
        if (totalHolders > CONFIG.MAX_HOLDERS_DISPLAY) {
            holders = holders.slice(0, CONFIG.MAX_HOLDERS_DISPLAY);
            state.isFullList = false;
        } else {
            state.isFullList = true;
        }
        
        return {
            holders: holders.map((h, i) => ({
                ...h,
                rank: i + 1,
                percentage: state.totalSupplyNum > 0 ? (h.amount / state.totalSupplyNum) * 100 : 0
            })),
            totalHolders,
            isFullList: state.isFullList
        };
        
    } catch (error) {
        console.warn('getProgramAccounts failed, using fallback:', error);
        return await fetchTopHoldersFallback();
    }
}

async function fetchTopHoldersFallback() {
    try {
        const mintPubkey = new state.solanaWeb3.PublicKey(CONFIG.TOKEN_MINT);
        const largestAccounts = await state.connection.getTokenLargestAccounts(mintPubkey);
        
        const holders = [];
        for (const { address, amount } of largestAccounts.value) {
            const accountInfo = await state.connection.getAccountInfo(address);
            if (!accountInfo) continue;
            
            const tokenAccount = state.splToken.AccountLayout.decode(accountInfo.data);
            const owner = new state.solanaWeb3.PublicKey(tokenAccount.owner).toBase58();
            const amountDecimal = Number(tokenAccount.amount) / Math.pow(10, state.currentDecimals);
            
            holders.push({ owner, amount: amountDecimal });
        }
        
        holders.sort((a, b) => b.amount - a.amount);
        
        return {
            holders: holders.map((h, i) => ({
                ...h,
                rank: i + 1,
                percentage: state.totalSupplyNum > 0 ? (h.amount / state.totalSupplyNum) * 100 : 0
            })),
            totalHolders: largestAccounts.value.length,
            isFullList: false
        };
    } catch (error) {
        console.error('Fallback holder fetch failed:', error);
        throw error;
    }
}

// ========== UI RENDERING ==========
function renderHoldersTable() {
    if (!state.allHolders.length) {
        elements.holderContainer.innerHTML = '<div style="padding:20px;text-align:center;">No holders found.</div>';
        return;
    }

    let sorted = [...state.allHolders];
    
    // Apply sorting
    if (state.sortField === 'amount') {
        sorted.sort((a, b) => state.sortDirection === 'desc' ? b.amount - a.amount : a.amount - b.amount);
    } else if (state.sortField === 'rank') {
        sorted.sort((a, b) => state.sortDirection === 'asc' ? a.rank - b.rank : b.rank - a.rank);
    } else if (state.sortField === 'percentage') {
        sorted.sort((a, b) => state.sortDirection === 'desc' ? b.percentage - a.percentage : a.percentage - b.percentage);
    }

    let html = `
        <table>
            <thead>
                <tr>
                    <th data-sort="rank">#</th>
                    <th>OWNER</th>
                    <th data-sort="amount">BALANCE</th>
                    <th data-sort="percentage">%</th>
                </tr>
            </thead>
            <tbody>
    `;
    
    for (const h of sorted) {
        html += `
            <tr>
                <td style="opacity:0.6;">${h.rank}</td>
                <td title="${h.owner}">${shortAddress(h.owner)}</td>
                <td style="text-align:right">${formatNumber(h.amount, state.currentDecimals)}</td>
                <td style="text-align:right">${h.percentage.toFixed(4)}%</td>
            </tr>
        `;
    }
    
    html += '</tbody></table>';
    elements.holderContainer.innerHTML = html;
    
    // Add sort event listeners
    elements.holderContainer.querySelectorAll('th[data-sort]').forEach(th => {
        th.addEventListener('click', () => {
            const field = th.getAttribute('data-sort');
            if (state.sortField === field) {
                state.sortDirection = state.sortDirection === 'desc' ? 'asc' : 'desc';
            } else {
                state.sortField = field;
                state.sortDirection = (field === 'rank') ? 'asc' : 'desc';
            }
            renderHoldersTable();
            updateSortButtons();
        });
    });
}

function updateSortButtons() {
    const getArrow = (field) => {
        if (state.sortField !== field) return '⇅';
        return state.sortDirection === 'desc' ? '▼' : '▲';
    };
    
    elements.sortControls.innerHTML = `
        <button class="sort-btn ${state.sortField==='amount'?'active':''}" data-sort="amount">💎 Balance ${getArrow('amount')}</button>
        <button class="sort-btn ${state.sortField==='rank'?'active':''}" data-sort="rank">🏆 Rank ${getArrow('rank')}</button>
        <button class="sort-btn ${state.sortField==='percentage'?'active':''}" data-sort="percentage">📊 % Supply ${getArrow('percentage')}</button>
    `;
    
    // Add event listeners to sort buttons
    elements.sortControls.querySelectorAll('.sort-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const field = btn.getAttribute('data-sort');
            if (state.sortField === field) {
                state.sortDirection = state.sortDirection === 'desc' ? 'asc' : 'desc';
            } else {
                state.sortField = field;
                state.sortDirection = (field === 'rank') ? 'asc' : 'desc';
            }
            renderHoldersTable();
            updateSortButtons();
        });
    });
}

function updateTokenInfo(mintInfo, metadata, price) {
    state.currentDecimals = mintInfo.decimals;
    state.totalSupplyNum = Number(mintInfo.supply) / Math.pow(10, state.currentDecimals);
    
    elements.tokenDecimals.textContent = state.currentDecimals;
    elements.tokenSupply.textContent = `${formatNumber(state.totalSupplyNum)} (${mintInfo.supply} raw)`;
    elements.mintAuthority.textContent = mintInfo.mintAuthority ? mintInfo.mintAuthority.toBase58() : 'None (immutable)';
    elements.freezeAuthority.textContent = mintInfo.freezeAuthority ? mintInfo.freezeAuthority.toBase58() : 'None';
    
    elements.tokenName.textContent = metadata.name;
    elements.tokenSymbol.textContent = metadata.symbol;
    elements.metadataUri.textContent = metadata.uri.length > 48 ? metadata.uri.slice(0, 45) + '…' : metadata.uri;
    
    if (price) {
        elements.pricePreview.innerHTML = `<span>${price}</span>`;
    }
}

// ========== MAIN DATA LOADING ==========
async function loadTokenData() {
    if (state.isLoading) return;
    
    showLoading(true);
    setStatus('loading');
    
    try {
        const mintPubkey = new state.solanaWeb3.PublicKey(CONFIG.TOKEN_MINT);
        
        // Fetch basic token info
        const mintInfo = await state.splToken.getMint(state.connection, mintPubkey);
        
        // Fetch metadata and price in parallel
        const [metadata, price] = await Promise.all([
            fetchMetadata(mintPubkey),
            fetchPrice()
        ]);
        
        // Update UI with token info
        updateTokenInfo(mintInfo, metadata, price);
        
        // Fetch holders with timeout
        const holdersPromise = fetchHoldersWithOptimization();
        const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Holders fetch timeout')), CONFIG.HOLDERS_TIMEOUT)
        );
        
        const holdersResult = await Promise.race([holdersPromise, timeoutPromise]);
        
        state.allHolders = holdersResult.holders;
        state.isFullList = holdersResult.isFullList;
        
        // Update holder count display
        if (elements.holderCount) {
            const displayText = state.isFullList 
                ? `(${holdersResult.totalHolders} accounts)` 
                : `(showing top ${holdersResult.holders.length} of ${holdersResult.totalHolders} holders)`;
            elements.holderCount.textContent = displayText;
        }
        
        // Render holders table
        renderHoldersTable();
        updateSortButtons();
        
        // Update status
        setStatus('live');
        state.lastRefresh = new Date();
        
        // Update refresh info
        if (elements.refreshInfo) {
            elements.refreshInfo.textContent = `Last refresh: ${state.lastRefresh.toLocaleTimeString()} • Auto-refresh every ${CONFIG.REFRESH_INTERVAL/1000}s`;
        }
        
    } catch (error) {
        console.error('Token data loading failed:', error);
        setStatus('error');
        showError(`Failed to load token data: ${error.message}. Please try again.`);
    } finally {
        showLoading(false);
    }
}

// ========== INITIALIZATION ==========
async function initTokenViewer() {
    try {
        // Load Solana libraries
        await loadSolanaLibraries();
        
        // Create RPC connection
        await createConnection();
        
        // Initial data load
        await loadTokenData();
        
        // Set up auto-refresh
        setInterval(loadTokenData, CONFIG.REFRESH_INTERVAL);
        
        // Add refresh button listener
        const refreshBtn = document.getElementById('refreshBtn');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', loadTokenData);
        }
        
        console.log('✅ Token Viewer initialized successfully');
        
    } catch (error) {
        console.error('❌ Token Viewer initialization failed:', error);
        showError(`Initialization failed: ${error.message}`);
    }
}

// ========== START APPLICATION ==========
document.addEventListener('DOMContentLoaded', initTokenViewer);

// ========== EXPORT FOR TESTING ==========
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { CONFIG, state, initTokenViewer };
}
