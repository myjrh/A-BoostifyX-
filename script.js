// script.js
import { auth, db } from './firebase.js';
import { 
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    signOut, 
    onAuthStateChanged 
} from 'firebase/auth';
import { 
    collection, 
    doc, 
    setDoc, 
    getDoc, 
    getDocs, 
    updateDoc, 
    addDoc, 
    query, 
    where, 
    orderBy, 
    onSnapshot, 
    serverTimestamp,
    increment,
    runTransaction
} from 'firebase/firestore';

// ========== GLOBAL VARIABLES ==========
let currentUser = null;
let currentUserData = null;

// ========== THEME TOGGLE ==========
const themeToggle = document.getElementById('theme-toggle');
if (themeToggle) {
    themeToggle.addEventListener('click', () => {
        document.body.classList.toggle('dark');
        document.body.classList.toggle('light');
        themeToggle.textContent = document.body.classList.contains('dark') ? '☀️' : '🌙';
    });
    // Set initial theme
    if (!document.body.classList.contains('dark') && !document.body.classList.contains('light')) {
        document.body.classList.add('dark');
        themeToggle.textContent = '☀️';
    }
}

// ========== AUTH STATE LISTENER ==========
onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    if (user) {
        // Fetch user data from Firestore
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        if (userDoc.exists()) {
            currentUserData = userDoc.data();
        }
        // Update UI based on page
        handleAuthState(true);
    } else {
        currentUserData = null;
        handleAuthState(false);
    }
});

function handleAuthState(isLoggedIn) {
    const path = window.location.pathname.split('/').pop();
    if (isLoggedIn) {
        // Redirect to dashboard if on login or index
        if (path === 'login.html' || path === 'index.html' || path === '') {
            window.location.href = 'dashboard.html';
        }
        // Update dashboard elements if on dashboard
        if (path === 'dashboard.html') {
            loadDashboardData();
        }
        // Show logout button
        const logoutBtn = document.getElementById('logout-btn');
        if (logoutBtn) logoutBtn.style.display = 'inline-block';
    } else {
        // Redirect to login if on protected pages
        const protectedPages = ['dashboard.html', 'deposit.html'];
        if (protectedPages.includes(path)) {
            window.location.href = 'login.html';
        }
        // Hide logout button
        const logoutBtn = document.getElementById('logout-btn');
        if (logoutBtn) logoutBtn.style.display = 'none';
    }
}

// ========== LOGOUT ==========
document.addEventListener('click', (e) => {
    if (e.target.id === 'logout-btn') {
        signOut(auth);
    }
});

// ========== LOGIN / SIGNUP PAGE ==========
if (window.location.pathname.includes('login.html')) {
    const formTitle = document.getElementById('form-title');
    const authSubmit = document.getElementById('auth-submit');
    const switchLink = document.getElementById('switch-to-signup');
    const loginForm = document.getElementById('login-form');
    let isLogin = true;

    switchLink.addEventListener('click', (e) => {
        e.preventDefault();
        isLogin = !isLogin;
        formTitle.textContent = isLogin ? 'Login' : 'Sign Up';
        authSubmit.textContent = isLogin ? 'Login' : 'Sign Up';
        switchLink.textContent = isLogin ? 'Sign up' : 'Login';
        document.getElementById('toggle-auth').innerHTML = isLogin ? 
            "Don't have an account? <a href='#' id='switch-to-signup'>Sign up</a>" : 
            "Already have an account? <a href='#' id='switch-to-signup'>Login</a>";
    });

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('email').value;
        const password = document.getElementById('password').value;

        try {
            if (isLogin) {
                await signInWithEmailAndPassword(auth, email, password);
            } else {
                // Sign up
                const userCred = await createUserWithEmailAndPassword(auth, email, password);
                const user = userCred.user;
                // Generate unique user ID (BX + 4-digit number)
                let userId = '';
                let unique = false;
                while (!unique) {
                    const randomNum = Math.floor(1000 + Math.random() * 9000);
                    userId = 'BX' + randomNum;
                    const q = query(collection(db, 'users'), where('userid', '==', userId));
                    const snap = await getDocs(q);
                    if (snap.empty) unique = true;
                }
                // Create user document
                await setDoc(doc(db, 'users', user.uid), {
                    email: email,
                    userid: userId,
                    balance: 0,
                    created: serverTimestamp()
                });
            }
        } catch (error) {
            alert(error.message);
        }
    });
}

// ========== DASHBOARD ==========
async function loadDashboardData() {
    if (!currentUser || !currentUserData) return;

    // Display user info
    document.getElementById('user-email').textContent = currentUser.email;
    document.getElementById('user-id').textContent = currentUserData.userid;
    document.getElementById('user-balance').textContent = currentUserData.balance.toFixed(2);

    // Load notifications
    const notificationsQuery = query(
        collection(db, 'notifications'),
        where('userId', '==', currentUser.uid),
        orderBy('date', 'desc')
    );
    onSnapshot(notificationsQuery, (snapshot) => {
        const list = document.getElementById('notification-list');
        list.innerHTML = '';
        snapshot.forEach(doc => {
            const notif = doc.data();
            const li = document.createElement('li');
            li.textContent = notif.message;
            if (notif.status === 'unread') {
                li.style.fontWeight = 'bold';
                // Mark as read after displaying (optional)
                // updateDoc(doc.ref, { status: 'read' });
            }
            list.appendChild(li);
        });
    });

    // Load services for dropdown
    const servicesSnap = await getDocs(collection(db, 'services'));
    const select = document.getElementById('service-select');
    select.innerHTML = '<option value="">Select Service</option>';
    servicesSnap.forEach(doc => {
        const s = doc.data();
        const option = document.createElement('option');
        option.value = doc.id;
        option.textContent = `${s.name} - $${s.pricePerThousand}/1k (Min: ${s.minQty}, Max: ${s.maxQty})`;
        option.dataset.price = s.pricePerThousand;
        option.dataset.min = s.minQty;
        option.dataset.max = s.maxQty;
        select.appendChild(option);
    });

    // Price calculation
    const quantityInput = document.getElementById('quantity');
    const priceSpan = document.getElementById('calculated-price');
    function updatePrice() {
        const selected = select.options[select.selectedIndex];
        if (selected.value && quantityInput.value) {
            const pricePerThousand = parseFloat(selected.dataset.price);
            const qty = parseInt(quantityInput.value);
            if (!isNaN(pricePerThousand) && !isNaN(qty)) {
                const price = (qty / 1000) * pricePerThousand;
                priceSpan.textContent = price.toFixed(2);
            }
        } else {
            priceSpan.textContent = '0.00';
        }
    }
    select.addEventListener('change', updatePrice);
    quantityInput.addEventListener('input', updatePrice);

    // Order form submission
    const orderForm = document.getElementById('order-form');
    orderForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const serviceId = select.value;
        const link = document.getElementById('link').value;
        const quantity = parseInt(document.getElementById('quantity').value);
        const price = parseFloat(priceSpan.textContent);

        if (!serviceId || !link || !quantity) {
            alert('Please fill all fields');
            return;
        }

        // Check balance
        if (currentUserData.balance < price) {
            alert('Insufficient balance. Redirecting to deposit page.');
            window.location.href = 'deposit.html';
            return;
        }

        try {
            // Place order in transaction to deduct balance
            await runTransaction(db, async (transaction) => {
                const userRef = doc(db, 'users', currentUser.uid);
                const userDoc = await transaction.get(userRef);
                if (!userDoc.exists()) throw 'User not found';
                if (userDoc.data().balance < price) throw 'Insufficient balance';

                // Update balance
                transaction.update(userRef, { balance: increment(-price) });

                // Create order
                const orderRef = doc(collection(db, 'orders'));
                transaction.set(orderRef, {
                    userId: currentUser.uid,
                    service: serviceId,
                    link: link,
                    quantity: quantity,
                    price: price,
                    status: 'pending',
                    date: serverTimestamp()
                });
            });

            alert('Order placed successfully!');
            // Refresh balance
            const userDoc = await getDoc(doc(db, 'users', currentUser.uid));
            currentUserData = userDoc.data();
            document.getElementById('user-balance').textContent = currentUserData.balance.toFixed(2);
            orderForm.reset();
            priceSpan.textContent = '0.00';
            loadOrderHistory(); // Refresh history
        } catch (error) {
            alert(error.message || 'Order failed');
        }
    });

    // Load order history
    loadOrderHistory();
}

async function loadOrderHistory() {
    const ordersQuery = query(
        collection(db, 'orders'),
        where('userId', '==', currentUser.uid),
        orderBy('date', 'desc')
    );
    const ordersSnap = await getDocs(ordersQuery);
    const tbody = document.getElementById('order-list');
    tbody.innerHTML = '';
    ordersSnap.forEach(doc => {
        const o = doc.data();
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${o.service}</td>
            <td>${o.link.substring(0, 30)}...</td>
            <td>${o.quantity}</td>
            <td>$${o.price.toFixed(2)}</td>
            <td>${o.status}</td>
            <td>${o.date?.toDate().toLocaleString() || 'N/A'}</td>
        `;
        tbody.appendChild(tr);
    });
}

// ========== DEPOSIT PAGE ==========
if (window.location.pathname.includes('deposit.html')) {
    const amountInput = document.getElementById('deposit-amount');
    const payNowBtn = document.getElementById('pay-now');
    const generateQrBtn = document.getElementById('generate-qr');
    const qrContainer = document.getElementById('qr-container');
    const qrImg = document.getElementById('qr-code');
    const iHavePaidBtn = document.getElementById('i-have-paid');

    payNowBtn.addEventListener('click', () => {
        const amount = parseFloat(amountInput.value);
        if (isNaN(amount) || amount <= 0) {
            alert('Enter a valid amount');
            return;
        }
        const upiLink = `upi://pay?pa=9019123302@fam&pn=Imran&am=${amount}&cu=INR`;
        window.location.href = upiLink;
    });

    generateQrBtn.addEventListener('click', () => {
        const amount = parseFloat(amountInput.value);
        if (isNaN(amount) || amount <= 0) {
            alert('Enter a valid amount');
            return;
        }
        const upiLink = `upi://pay?pa=9019123302@fam&pn=Imran&am=${amount}&cu=INR`;
        const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(upiLink)}`;
        qrImg.src = qrUrl;
        qrContainer.style.display = 'block';
        iHavePaidBtn.style.display = 'inline-block';
    });

    iHavePaidBtn.addEventListener('click', async () => {
        const amount = parseFloat(amountInput.value);
        if (isNaN(amount) || amount <= 0) {
            alert('Enter a valid amount');
            return;
        }
        if (!currentUser) {
            alert('You must be logged in');
            return;
        }
        // Create deposit request
        await addDoc(collection(db, 'deposits'), {
            userId: currentUser.uid,
            amount: amount,
            status: 'pending',
            date: serverTimestamp()
        });
        alert('Deposit request submitted. Admin will approve shortly.');
        amountInput.value = '';
        qrContainer.style.display = 'none';
        iHavePaidBtn.style.display = 'none';
    });
}

// ========== CONTACT PAGE ==========
if (window.location.pathname.includes('contact.html')) {
    const contactForm = document.getElementById('contact-form');
    contactForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = document.getElementById('contact-name').value;
        const email = document.getElementById('contact-email').value;
        const message = document.getElementById('contact-message').value;
        const fullMessage = `Name: ${name}%0AEmail: ${email}%0AMessage: ${message}`;
        const whatsappUrl = `https://wa.me/+6282298431688?text=${encodeURIComponent(fullMessage)}`;
        window.open(whatsappUrl, '_blank');
    });
}

// ========== ADMIN PAGE ==========
if (window.location.pathname.includes('admin.html')) {
    const adminLoginForm = document.getElementById('admin-login-form');
    const adminLoginDiv = document.getElementById('admin-login');
    const adminPanel = document.getElementById('admin-panel');

    // Check session storage for admin login
    if (sessionStorage.getItem('adminLoggedIn') === 'true') {
        adminLoginDiv.style.display = 'none';
        adminPanel.style.display = 'block';
        loadAdminData();
    }

    adminLoginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const username = document.getElementById('admin-username').value;
        const password = document.getElementById('admin-password').value;
        if (username === 'md admin' && password === '1316781hfw1') {
            sessionStorage.setItem('adminLoggedIn', 'true');
            adminLoginDiv.style.display = 'none';
            adminPanel.style.display = 'block';
            loadAdminData();
        } else {
            alert('Invalid credentials');
        }
    });

    // Tab switching
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(btn.dataset.tab).classList.add('active');
        });
    });
}

async function loadAdminData() {
    // Pending orders
    const pendingOrdersQuery = query(collection(db, 'orders'), where('status', '==', 'pending'));
    onSnapshot(pendingOrdersQuery, (snapshot) => {
        const tbody = document.getElementById('pending-orders-list');
        tbody.innerHTML = '';
        snapshot.forEach(doc => {
            const o = doc.data();
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${doc.id}</td>
                <td>${o.userId}</td>
                <td>${o.service}</td>
                <td>${o.link}</td>
                <td>${o.quantity}</td>
                <td>$${o.price.toFixed(2)}</td>
                <td><button class="btn small complete-order" data-id="${doc.id}">Complete</button></td>
            `;
            tbody.appendChild(tr);
        });
    });

    // Deposit requests
    const depositsQuery = query(collection(db, 'deposits'), where('status', '==', 'pending'));
    onSnapshot(depositsQuery, (snapshot) => {
        const tbody = document.getElementById('deposits-list');
        tbody.innerHTML = '';
        snapshot.forEach(doc => {
            const d = doc.data();
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${doc.id}</td>
                <td>${d.userId}</td>
                <td>$${d.amount.toFixed(2)}</td>
                <td>${d.date?.toDate().toLocaleString() || 'N/A'}</td>
                <td><button class="btn small approve-deposit" data-id="${doc.id}" data-user="${d.userId}" data-amount="${d.amount}">Approve</button></td>
            `;
            tbody.appendChild(tr);
        });
    });

    // Services list for editing
    loadServicesForEdit();

    // Add service form
    document.getElementById('add-service-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('service-name').value;
        const price = parseFloat(document.getElementById('service-price').value);
        const min = parseInt(document.getElementById('service-min').value);
        const max = parseInt(document.getElementById('service-max').value);
        await addDoc(collection(db, 'services'), {
            name: name,
            pricePerThousand: price,
            minQty: min,
            maxQty: max
        });
        alert('Service added');
        e.target.reset();
        loadServicesForEdit();
    });

    // Event delegation for complete order, approve deposit, edit service
    document.addEventListener('click', async (e) => {
        if (e.target.classList.contains('complete-order')) {
            const orderId = e.target.dataset.id;
            const orderRef = doc(db, 'orders', orderId);
            const orderSnap = await getDoc(orderRef);
            const order = orderSnap.data();
            await updateDoc(orderRef, { status: 'completed' });
            // Create notification for user
            await addDoc(collection(db, 'notifications'), {
                userId: order.userId,
                message: 'Congratulations! Your order is complete',
                status: 'unread',
                date: serverTimestamp()
            });
        }

        if (e.target.classList.contains('approve-deposit')) {
            const depositId = e.target.dataset.id;
            const userId = e.target.dataset.user;
            const amount = parseFloat(e.target.dataset.amount);
            // Update deposit status and add balance to user
            await runTransaction(db, async (transaction) => {
                const depositRef = doc(db, 'deposits', depositId);
                const userRef = doc(db, 'users', userId);
                transaction.update(depositRef, { status: 'approved' });
                transaction.update(userRef, { balance: increment(amount) });
            });
        }

        if (e.target.classList.contains('edit-service')) {
            const serviceId = e.target.dataset.id;
            const newPrice = prompt('Enter new price per 1000:');
            if (newPrice) {
                await updateDoc(doc(db, 'services', serviceId), {
                    pricePerThousand: parseFloat(newPrice)
                });
                loadServicesForEdit();
            }
        }

        if (e.target.classList.contains('delete-service')) {
            if (confirm('Are you sure?')) {
                const serviceId = e.target.dataset.id;
                await deleteDoc(doc(db, 'services', serviceId));
                loadServicesForEdit();
            }
        }
    });
}

async function loadServicesForEdit() {
    const servicesSnap = await getDocs(collection(db, 'services'));
    const tbody = document.getElementById('services-list');
    tbody.innerHTML = '';
    servicesSn