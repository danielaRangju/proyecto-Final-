
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js";
import { getFirestore, collection, addDoc, getDocs, deleteDoc, doc, updateDoc, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";


const firebaseConfig = {
  apiKey: "AIzaSyCmX8_daFS42eDHQZXsaVLE8vlw5FkFLgc",
  authDomain: "scamb-bedfa.firebaseapp.com",
  projectId: "scamb-bedfa",
  storageBucket: "scamb-bedfa.firebasestorage.app",
  messagingSenderId: "1084286908468",
  appId: "1:1084286908468:web:83320fca87480a4c10f989",
  measurementId: "G-PXC7D21PSN"
};


const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app); 

let currentEditId = null;
let unsubscribeProducts = null;

window.logout = logout;
window.switchView = switchView;
window.saveProduct = saveProduct;
window.deleteProduct = deleteProduct;
window.buscarPorCodigo = buscarPorCodigo;
window.editProduct = editProduct;
window.cancelEdit = cancelEdit;
window.handleEmployeeScan = handleEmployeeScan;
window.handleMaterialScan = handleMaterialScan;
window.resetCheckout = resetCheckout;


document.addEventListener('DOMContentLoaded', () => {
    const formulario = document.getElementById('loginForm');
    if (formulario) {
        formulario.addEventListener('submit', (event) => {
            event.preventDefault(); 
            login(); 
        });
    }

    // Escucha el estado de la sesión de manera segura
    onAuthStateChanged(auth, (user) => {
        if (user) {
            console.log("Sesión activa detectada:", user.email);
            document.getElementById('loginView').classList.remove('active');
            document.getElementById('mainNav').classList.remove('hidden');
            document.getElementById('inventoryView').classList.add('active');
            document.getElementById('loginError').style.display = 'none';
            
            // Cargar datos asíncronos en tiempo real
            initRealtimeProducts();
            iniciarEscuchaRFID(); 
        } else {
            ejecutarLimpiezaUI();
        }
    });
});

// --- LÓGICA DE SESIÓN ---
async function login() {
    let user = document.getElementById('usernameInput').value.trim().toLowerCase();
    const pass = document.getElementById('passwordInput').value.trim();

    if (!user.includes('@')) {
        user = user + '@scamb.com';
    }

    try {
        await signInWithEmailAndPassword(auth, user, pass);
    } catch (error) {
        console.error("Error de autenticación:", error.message);
        document.getElementById('loginError').style.display = 'block';
    }
}

async function logout() {
    try {
        if (unsubscribeProducts) unsubscribeProducts(); // Apaga la escucha en tiempo real
        await signOut(auth);
    } catch (error) {
        console.error("Error al cerrar sesión", error);
    }
}

function ejecutarLimpiezaUI() {
    document.getElementById('mainNav').classList.add('hidden');
    document.getElementById('inventoryView').classList.remove('active');
    document.getElementById('transactionView').classList.remove('active');
    document.getElementById('checkoutView').classList.remove('active');
    document.getElementById('loginView').classList.add('active');
    
    document.getElementById('productList').innerHTML = '';
    document.getElementById('transactionList').innerHTML = '';
    document.getElementById('usernameInput').value = '';
    document.getElementById('passwordInput').value = '';
}

// --- NAVEGACIÓN SPA ---
function switchView(viewId) {
    document.querySelectorAll('.view-container').forEach(view => {
        view.classList.remove('active');
    });
    
    document.getElementById(viewId).classList.add('active');

    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    
    if (event && event.currentTarget) {
        event.currentTarget.classList.add('active');
    }

    if(viewId === 'checkoutView') {
        setTimeout(() => { document.getElementById('empScannedId').focus(); }, 100);
    } else if(viewId === 'transactionView') {
        loadTransactions(); 
    }
}

// --- INVENTARIO EN TIEMPO REAL (onSnapshot) ---
function initRealtimeProducts() {
    const q = collection(db, "Productos");
    unsubscribeProducts = onSnapshot(q, (querySnapshot) => {
        const list = document.getElementById('productList');
        list.innerHTML = ''; 
        
        querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            renderProductCard(docSnap.id, data.codigoBarras, data.nombre, data.categoria, data.stock, data.stockMinimo, data.stockMaximo);
        });
    }, (error) => {
        console.error("Error en tiempo real de productos:", error);
    });
}

function renderProductCard(id, barcode, name, cat, qty, min, max) {
    const list = document.getElementById('productList');
    const card = document.createElement('article');
    card.className = 'product-card card';
    card.dataset.id = id; 
    
    const safeBarcode = barcode || '';
    const safeName = name ? name.replace(/'/g, "\\'") : '';
    const safeCat = cat ? cat.replace(/'/g, "\\'") : '';
    const safeQty = qty || 0;
    const safeMin = min || 0;
    const safeMax = max || 0;

    // Alerta visual de stock crítico (Suma puntos por usabilidad)
    if (safeQty <= safeMin) {
        card.classList.add('stock-critico');
    }

    card.innerHTML = `
        <div class="prod-info">
            <span class="barcode-badge">#${safeBarcode || 'Sin código'}</span>
            <h3>${name || 'Sin nombre'}</h3>
            <p>${cat || 'General'} | <small>Mín: ${safeMin} - Máx: ${safeMax}</small></p>
        </div>
        <div class="prod-stock">
            <span class="qty">${safeQty}</span>
            <span class="unit-label">unidades</span>
            <div style="margin-top: 8px; display: flex; justify-content: center; gap: 12px;">
                <button onclick="editProduct('${id}', '${safeBarcode}', '${safeName}', '${safeCat}', ${safeQty}, ${safeMin}, ${safeMax})" style="background:none; border:none; font-size:1.2rem; cursor:pointer;" title="Editar">✏️</button>
                <button onclick="deleteProduct('${id}')" style="background:none; border:none; font-size:1.2rem; cursor:pointer;" title="Eliminar">🗑️</button>
            </div>
        </div>
    `;
    list.prepend(card);
}

async function saveProduct() {
    const barcode = document.getElementById('newProdBarcode').value.trim();
    const name = document.getElementById('newProdName').value.trim();
    const cat = document.getElementById('newProdCat').value.trim();
    const qty = document.getElementById('newProdQty').value.trim();
    const min = document.getElementById('newProdMin').value.trim();
    const max = document.getElementById('newProdMax').value.trim();

    if (!barcode || !name || !cat || !qty || !min || !max) {
        alert("Por favor, completa todos los campos.");
        return;
    }

    const productData = {
        codigoBarras: barcode,
        nombre: name,
        categoria: cat,
        stock: parseInt(qty),
        stockMinimo: parseInt(min),
        stockMaximo: parseInt(max)
    };

    try {
        if (currentEditId) {
            await updateDoc(doc(db, "Productos", currentEditId), productData);
            alert("¡Producto actualizado exitosamente!");
            cancelEdit();   
        } else {
            await addDoc(collection(db, "Productos"), productData);
            alert("¡Producto registrado en la nube!");
            cancelEdit(); 
        }
    } catch (e) {
        console.error("Error al guardar: ", e);
        alert("Hubo un error al guardar en la nube.");
    }
}

function editProduct(id, barcode, name, cat, qty, min, max) {
    currentEditId = id; 
    
    document.getElementById('newProdBarcode').value = barcode;
    document.getElementById('newProdName').value = name;
    document.getElementById('newProdCat').value = cat;
    document.getElementById('newProdQty').value = qty;
    document.getElementById('newProdMin').value = min;
    document.getElementById('newProdMax').value = max;

    const btnSubmit = document.getElementById('mainSubmitBtn');
    btnSubmit.textContent = 'Guardar Cambios';
    btnSubmit.style.backgroundColor = '#28a745'; 
    btnSubmit.style.borderColor = '#28a745';
    btnSubmit.style.color = 'white';
    
    document.getElementById('cancelEditBtn').style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function cancelEdit() {
    currentEditId = null;
    
    document.getElementById('newProdBarcode').value = '';
    document.getElementById('newProdName').value = '';
    document.getElementById('newProdCat').value = '';
    document.getElementById('newProdQty').value = '';
    document.getElementById('newProdMin').value = '';
    document.getElementById('newProdMax').value = '';

    const btnSubmit = document.getElementById('mainSubmitBtn');
    btnSubmit.textContent = 'Agregar Producto Manualmente';
    btnSubmit.style.backgroundColor = ''; 
    btnSubmit.style.borderColor = '';
    btnSubmit.style.color = '';
    
    document.getElementById('cancelEditBtn').style.display = 'none';
    document.getElementById('newProdBarcode').focus();
}

async function deleteProduct(id) {
    if(confirm("¿Seguro que deseas eliminar este producto de la base de datos en la nube?")) {
        try {
            await deleteDoc(doc(db, "Productos", id));
            // No hace falta remover el HTML manualmente, onSnapshot lo actualizará solo de inmediato.
        } catch (e) {
            console.error("Error al eliminar documento: ", e);
            alert("No se pudo eliminar el producto.");
        }
    }
}

async function buscarPorCodigo(event) {
    if (event.key === 'Enter') {
        event.preventDefault(); 
        
        const barcodeInput = document.getElementById('newProdBarcode');
        const code = barcodeInput.value.trim();
        if (!code) return;

        try {
            const q = query(collection(db, "Productos"), where("codigoBarras", "==", code));
            const querySnapshot = await getDocs(q);

            if (!querySnapshot.empty) {
                const prodDoc = querySnapshot.docs[0];
                const docId = prodDoc.id;
                const currentStock = prodDoc.data().stock || 0;
                
                await updateDoc(doc(db, "Productos", docId), {
                    stock: currentStock + 1
                });
                
                cancelEdit();
            } else {
                document.getElementById('newProdName').focus();
            }
        } catch (e) {
            console.error("Error al buscar/actualizar por escáner: ", e);
        }
    }
}

// --- LÓGICA DE SALIDA CON RFID CLOUD ---
function iniciarEscuchaRFID() {
    const rfidRef = doc(db, "LectorRFID", "Estado");
    
    onSnapshot(rfidRef, async (documento) => {
        if (documento.exists()) {
            const datos = documento.data();
            const uid = datos.ultimoUID;
            
            if (uid && uid.trim() !== "") {
                console.log("Nueva tarjeta detectada desde hardware: ", uid);
                
                try {
                    await updateDoc(rfidRef, { ultimoUID: "" });
                } catch (e) {
                    console.error("Error al limpiar Firebase rfid: ", e);
                }
                
                if (document.getElementById('checkoutView').classList.contains('active')) {
                    const uidLimpio = uid.trim();
                    document.getElementById('empScannedId').value = uidLimpio;
                    procesarAutenticacionEmpleado(uidLimpio);
                }
            }
        }
    });
}

async function handleEmployeeScan(e) {
    if (e.key === 'Enter') {
        e.preventDefault();
        const empId = document.getElementById('empScannedId').value.trim();
        if (!empId) return;
        procesarAutenticacionEmpleado(empId);
    }
}

async function procesarAutenticacionEmpleado(idEmpleado) {
    try {
        const q = query(collection(db, "Empleados"), where("id", "==", idEmpleado));
        const querySnapshot = await getDocs(q);
        
        if (!querySnapshot.empty) {
            const empDoc = querySnapshot.docs[0].data();
            currentCheckoutEmployee = empDoc;
            
            document.getElementById('dispEmpName').textContent = empDoc.nombre;
            document.getElementById('dispEmpRole').textContent = empDoc.puesto;
            
            document.getElementById('employeeInfoDisplay').style.display = 'block';
            document.getElementById('materialCheckoutSection').style.display = 'block';
            
            document.getElementById('matScannedBarcode').focus(); 
            hideMessages();
        } else {
            document.getElementById('employeeInfoDisplay').style.display = 'none';
            document.getElementById('materialCheckoutSection').style.display = 'none';
            showError("ACCESO DENEGADO: El ID [" + idEmpleado + "] no está registrado.");
        }
    } catch(err) {
        console.error(err);
    }
}

async function handleMaterialScan(e) {
     if (e.key === 'Enter') {
        e.preventDefault();
        const barcodeInput = document.getElementById('matScannedBarcode');
        const barcode = barcodeInput.value.trim();
        
        if (!barcode) return;
        
        if (!currentCheckoutEmployee) {
            showError("Primero debes verificar un empleado válido.");
            barcodeInput.value = '';
            return;
        }

        try {
            const q = query(collection(db, "Productos"), where("codigoBarras", "==", barcode));
            const querySnapshot = await getDocs(q);
            
            if (!querySnapshot.empty) {
                const matDoc = querySnapshot.docs[0];
                const matId = matDoc.id;
                const matData = matDoc.data();

                if (matData.stock <= 0) {
                    showError("Sin existencias en almacén para: " + matData.nombre);
                    barcodeInput.value = '';
                    return;
                }

                barcodeInput.disabled = true;

                document.getElementById('dispMatName').textContent = matData.nombre;
                document.getElementById('dispMatBarcode').textContent = matData.codigoBarras;
                document.getElementById('dispMatCat').textContent = matData.categoria;
                document.getElementById('materialInfoDisplay').style.display = 'block';

                const nuevoStock = matData.stock - 1;
                await updateDoc(doc(db, "Productos", matId), { stock: nuevoStock });

                const fechaActual = new Date();
                const dia = String(fechaActual.getDate()).padStart(2, '0');
                const mes = String(fechaActual.getMonth() + 1).padStart(2, '0');
                const anio = fechaActual.getFullYear();
                let horas = fechaActual.getHours();
                const ampm = horas >= 12 ? 'PM' : 'AM';
                horas = horas % 12;
                horas = horas ? horas : 12; 
                const horasStr = String(horas).padStart(2, '0');
                const minutos = String(fechaActual.getMinutes()).padStart(2, '0');
                const fechaFormateada = `${dia}/${mes}/${anio} ${horasStr}:${minutos} ${ampm}`;

                await addDoc(collection(db, "Historial"), {
                    fecha: fechaFormateada,
                    producto: matData.nombre, 
                    tipo: "Salida",
                    trabajador: currentCheckoutEmployee.nombre,
                    timestamp: fechaActual.getTime(),
                    cantidad: 1 
                });

                showSuccess(`¡Salida exitosa de: ${matData.nombre}!`);

                barcodeInput.value = '';
                barcodeInput.disabled = false;
                barcodeInput.focus(); 

                const resetBtn = document.getElementById('resetCheckoutBtn');
                if (resetBtn) {
                    resetBtn.textContent = "✔ Terminar / Cambiar Empleado";
                    resetBtn.style.display = 'block';
                }

            } else {
                showError("Código de barras no encontrado.");
                barcodeInput.value = '';
                barcodeInput.focus();
            }
        } catch(error) {
            console.error(error);
            showError("Error al procesar la salida.");
            barcodeInput.disabled = false;
            barcodeInput.focus();
        }
    }
}

function showSuccess(msg) {
    const msgEl = document.getElementById('checkoutSuccessMsg');
    if (msgEl) {
        msgEl.textContent = "✅ " + msg;
        msgEl.style.display = 'block';
    }
    const errorEl = document.getElementById('checkoutErrorMsg');
    if (errorEl) errorEl.style.display = 'none';
}

function showError(msg) {
    const msgEl = document.getElementById('checkoutErrorMsg');
    if (msgEl) {
        msgEl.textContent = "⛔ " + msg;
        msgEl.style.display = 'block';
    }
    const successEl = document.getElementById('checkoutSuccessMsg');
    if (successEl) successEl.style.display = 'none';
    alert(msg);
}

function hideMessages() {
    const successEl = document.getElementById('checkoutSuccessMsg');
    const errorEl = document.getElementById('checkoutErrorMsg');
    if (successEl) successEl.style.display = 'none';
    if (errorEl) errorEl.style.display = 'none';
}

function resetCheckout() {
    currentCheckoutEmployee = null; 
    
    document.getElementById('empScannedId').value = '';
    document.getElementById('matScannedBarcode').value = '';
    document.getElementById('matScannedBarcode').disabled = false;
    
    document.getElementById('dispMatName').textContent = '';
    document.getElementById('dispMatBarcode').textContent = '';
    document.getElementById('dispMatCat').textContent = '';

    document.getElementById('employeeInfoDisplay').style.display = 'none';
    document.getElementById('materialCheckoutSection').style.display = 'none';
    document.getElementById('materialInfoDisplay').style.display = 'none';
    document.getElementById('resetCheckoutBtn').style.display = 'none';
    hideMessages();
    
    document.getElementById('empScannedId').focus();
}

// --- HISTORIAL ---
async function loadTransactions() {
    const list = document.getElementById('transactionList');
    list.innerHTML = ''; 
    
    try {
        const querySnapshot = await getDocs(collection(db, "Historial"));
        const listaMovimientos = [];
        
        querySnapshot.forEach((doc) => {
            listaMovimientos.push(doc.data());
        });
        
        listaMovimientos.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        
        listaMovimientos.forEach((data) => {
            const card = document.createElement('article');
            card.className = 'transaction-card card';
            
            const tipo = data.tipo || 'Movimiento';
            const matName = data.producto || 'Producto Desconocido';
            const qty = data.cantidad || 1;
            const empName = data.trabajador || 'Trabajador Desconocido';
            const fecha = data.fecha || 'Fecha desconocida';

            const badgeClass = tipo.toUpperCase() === 'SALIDA' ? 'badge-salida' : 'badge';

            card.innerHTML = `
                <header class="card-header">
                    <span class="badge ${badgeClass}">${tipo}</span>
                    <h3 class="material-name">${matName}</h3>
                </header>
                <div class="transaction-details">
                    <p>Cantidad: ${qty} pz</p>
                    <p>Responsable: ${empName}</p>
                    <time class="datetime">${fecha}</time>
                </div>
            `;
            list.appendChild(card);
        });
        
        if(listaMovimientos.length === 0) {
            list.innerHTML = '<p style="text-align:center; color:#888; padding: 20px;">No hay movimientos registrados todavía.</p>';
        }
    } catch (error) {
        console.error("Error al cargar historial:", error);
    }
}