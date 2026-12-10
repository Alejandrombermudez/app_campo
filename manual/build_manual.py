# -*- coding: utf-8 -*-
"""Genera el Manual de usuario de App Campo (PDF) con las capturas de img/.

Uso (desde app_campo/manual):
  1. node servidor_manual.mjs      (o la entrada «app_campo-manual» de .claude/launch.json)
  2. node capturas.mjs             (rehace img/ con datos de ejemplo)
  3. python build_manual.py        (escribe Manual_Usuario_App_Campo.pdf)

Los predios y personas de las capturas son inventados. Fuentes: Poppins y Fraunces
(las de la app, convertidas a TTF en fuentes/, licencia OFL).
"""
import os
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Image, Table, TableStyle,
    ListFlowable, ListItem, PageBreak, KeepTogether, NextPageTemplate,
)

AQUI = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(AQUI, "img")
OUT = os.path.join(AQUI, "Manual_Usuario_App_Campo.pdf")
FUENTES = os.path.join(AQUI, "fuentes")

for nombre, archivo in [("Poppins", "poppins-latin-400-normal.ttf"), ("Poppins-Semi", "poppins-latin-600-normal.ttf"),
                        ("Poppins-Bold", "poppins-latin-700-normal.ttf"), ("Fraunces", "fraunces-latin-soft-normal.ttf")]:
    pdfmetrics.registerFont(TTFont(nombre, os.path.join(FUENTES, archivo)))
pdfmetrics.registerFontFamily("Poppins", normal="Poppins", bold="Poppins-Bold", italic="Poppins", boldItalic="Poppins-Bold")

# Paleta del Manual de Identidad 2024 (la misma de la app)
BOSQUE = colors.HexColor("#2f3f32")
BOSQUE_2 = colors.HexColor("#3d5141")
AMBAR = colors.HexColor("#e1a644")
HUESO = colors.HexColor("#f4efe6")
HUESO_2 = colors.HexColor("#ebe5d9")
TEXTO = colors.HexColor("#2a2622")
TENUE = colors.HexColor("#6f675d")
LINEA = colors.HexColor("#d9d1c3")
AMBAR_SUAVE = colors.HexColor("#f8ecd4")

PAGE_W, PAGE_H = letter
MARGEN = 0.75 * inch
ANCHO = PAGE_W - 2 * MARGEN
ANCHO_FOTO = 1.9 * inch

H1 = ParagraphStyle("H1", fontName="Fraunces", fontSize=21, leading=26, textColor=BOSQUE, spaceAfter=8, keepWithNext=1)
H2 = ParagraphStyle("H2", fontName="Poppins-Semi", fontSize=12.5, leading=17, textColor=BOSQUE, spaceBefore=4, spaceAfter=4, keepWithNext=1)
# El texto de entrada de un capítulo también se queda con lo que sigue (título + entrada + primer bloque juntos).
ENTRADA = ParagraphStyle("Entrada", fontName="Poppins", fontSize=10, leading=15, textColor=TEXTO, spaceAfter=12, keepWithNext=1)
CUERPO = ParagraphStyle("Cuerpo", fontName="Poppins", fontSize=10, leading=15, textColor=TEXTO, spaceAfter=6)
PASO = ParagraphStyle("Paso", parent=CUERPO, spaceAfter=3)
NOTA = ParagraphStyle("Nota", fontName="Poppins", fontSize=9.2, leading=13.5, textColor=BOSQUE)
PIE = ParagraphStyle("Pie", fontName="Poppins", fontSize=8.5, leading=11, textColor=TENUE, alignment=TA_CENTER, spaceBefore=4)
CELDA = ParagraphStyle("Celda", fontName="Poppins", fontSize=9.2, leading=13, textColor=TEXTO)
CELDA_T = ParagraphStyle("CeldaT", parent=CELDA, fontName="Poppins-Semi", textColor=colors.white)


def foto(nombre, ancho=ANCHO_FOTO):
    ruta = os.path.join(IMG, nombre)
    w, h = ImageReader(ruta).getSize()
    img = Image(ruta, width=ancho, height=ancho * h / w)
    t = Table([[img]], colWidths=[ancho])
    t.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 0.8, LINEA), ("ROUNDEDCORNERS", [8, 8, 8, 8]),
        ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    return t


def p(texto, estilo=CUERPO):
    return Paragraph(texto, estilo)


def pasos(items, numerados=True):
    return ListFlowable(
        [ListItem(p(t, PASO), leftIndent=14) for t in items],
        bulletType="1" if numerados else "bullet", start="1" if numerados else "•",
        bulletFontName="Poppins-Semi", bulletFontSize=9.5, bulletColor=BOSQUE if numerados else AMBAR,
        leftIndent=16,
    )


def consejo(texto, titulo="Consejo"):
    t = Table([[p(f"<font name='Poppins-Semi'>{titulo}.</font> {texto}", NOTA)]], colWidths=[None])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), AMBAR_SUAVE), ("ROUNDEDCORNERS", [8, 8, 8, 8]),
        ("LEFTPADDING", (0, 0), (-1, -1), 10), ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    return t


def fila(imagen, contenido, pie=None):
    """Captura a la izquierda, explicación a la derecha."""
    izq = [foto(imagen)] + ([p(pie, PIE)] if pie else [])
    t = Table([[izq, contenido]], colWidths=[ANCHO_FOTO + 0.25 * inch, ANCHO - ANCHO_FOTO - 0.25 * inch])
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (0, 0), 14),
        ("RIGHTPADDING", (1, 0), (1, 0), 0), ("TOPPADDING", (0, 0), (-1, -1), 0),
    ]))
    return KeepTogether([t, Spacer(1, 16)])


def par(a, pie_a, b, pie_b, ancho=ANCHO_FOTO):
    """Dos capturas lado a lado."""
    t = Table([[[foto(a, ancho), p(pie_a, PIE)], [foto(b, ancho), p(pie_b, PIE)]]], colWidths=[ANCHO / 2, ANCHO / 2])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                           ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
    return KeepTogether([t, Spacer(1, 14)])


def tabla(filas, anchos):
    datos = [[p(c, CELDA_T) for c in filas[0]]] + [[p(c, CELDA) for c in f] for f in filas[1:]]
    t = Table(datos, colWidths=anchos, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), BOSQUE), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, HUESO]),
        ("LINEBELOW", (0, 1), (-1, -1), 0.5, LINEA), ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 8), ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
        ("ROUNDEDCORNERS", [8, 8, 8, 8]),
    ]))
    return t


def seccion(numero, titulo, intro=None):
    out = [p(f"<font color='#e1a644'>{numero}</font>  {titulo}", H1)]
    if intro:
        out.append(p(intro, ENTRADA))
    return out


# ── Portada y pie de página ──────────────────────────────────
def portada(c, doc):
    c.saveState()
    c.setFillColor(HUESO_2)
    c.rect(0, 0, PAGE_W, PAGE_H, stroke=0, fill=1)
    alto = PAGE_H * 0.62
    c.setFillColor(BOSQUE)
    c.roundRect(-20, PAGE_H - alto, PAGE_W + 40, alto + 20, 36, stroke=0, fill=1)
    # anillos de la huella
    c.setStrokeColor(BOSQUE_2)
    c.setLineWidth(1.2)
    for r in range(40, 260, 26):
        c.circle(PAGE_W - 1.1 * inch, PAGE_H - 1.4 * inch, r, stroke=1, fill=0)
    c.setFillColor(AMBAR)
    c.setFont("Poppins-Bold", 10.5)
    c.drawString(MARGEN, PAGE_H - 1.35 * inch, "AMAZONÍA EMPRENDE · CAMPO")
    c.setFillColor(HUESO)
    c.setFont("Fraunces", 44)
    c.drawString(MARGEN, PAGE_H - 2.35 * inch, "App de Campo")
    c.setFont("Poppins", 17)
    c.drawString(MARGEN, PAGE_H - 2.85 * inch, "Manual de usuario")
    c.setFont("Poppins", 11.5)
    c.setFillColor(colors.HexColor("#cfd6cc"))
    lineas = ["Visita al predio: sitios de siembra y límite en el mapa,",
              "caracterización biofísica por sitio, evaluación de campo",
              "(AE-CAMPO-001) y encuesta socioeconómica. Cómo descargar",
              "los predios para trabajar sin señal y cómo sincronizar."]
    for i, l in enumerate(lineas):
        c.drawString(MARGEN, PAGE_H - 3.55 * inch - i * 17, l)
    c.setFillColor(TEXTO)
    c.setFont("Poppins-Semi", 11)
    c.drawString(MARGEN, 2.1 * inch, "Dirección de la app")
    c.setFont("Poppins", 11)
    c.drawString(MARGEN, 2.1 * inch - 17, "https://app-campo-gz5f.vercel.app")
    c.setFillColor(TENUE)
    c.setFont("Poppins", 9.5)
    c.drawString(MARGEN, 1.2 * inch, "Versión del 10 de diciembre de 2026. Las capturas usan predios y personas de ejemplo.")
    c.drawString(MARGEN, 1.2 * inch - 14, "Inspirar · Nutrir · Actuar")
    c.restoreState()


def pie_pagina(c, doc):
    c.saveState()
    c.setStrokeColor(LINEA)
    c.setLineWidth(0.6)
    c.line(MARGEN, 0.62 * inch, PAGE_W - MARGEN, 0.62 * inch)
    c.setFont("Poppins", 8.5)
    c.setFillColor(TENUE)
    c.drawString(MARGEN, 0.42 * inch, "App de Campo · Manual de usuario")
    c.drawRightString(PAGE_W - MARGEN, 0.42 * inch, str(doc.page))
    c.restoreState()


# ── Contenido ────────────────────────────────────────────────
H = []
H += [NextPageTemplate("contenido"), PageBreak()]

H += seccion("", "Cómo se trabaja con la app",
             "La app acompaña la visita al predio. En el mapa se verifican o se dibujan los <b>sitios de siembra</b> y el "
             "<b>límite del predio</b>; a cada sitio se le llena su <b>caracterización biofísica</b>, y además el predio tiene "
             "su <b>evaluación de campo</b> (AE-CAMPO-001) y su <b>encuesta socioeconómica</b>. Sin señal se trabaja igual: todo "
             "queda guardado en el celular hasta que pulses <b>Sincronizar</b>.")
H.append(p("En cada predio, el orden es este:", H2))
H.append(pasos([
    "<b>Antes de salir, con señal:</b> entra a la app, abre cada predio que vas a visitar y pulsa <b>Descargar para trabajar</b>.",
    "<b>En el predio:</b> abre el <b>Mapa del predio</b>. Verifica o dibuja los sitios de siembra, con su tipo de proyecto, y revisa el límite.",
    "<b>Caracterización biofísica:</b> desde el mapa, una por cada sitio confirmado, corregido o dibujado (cobertura, suelo y acceso).",
    "<b>Evaluación de campo</b> y <b>encuesta socioeconómica</b> del predio.",
    "<b>De regreso, con señal:</b> entra a <b>Sincronizar</b> y sube lo que hiciste.",
]))
H.append(Spacer(1, 8))
H.append(p("Hay dos tipos de predio", H2))
H.append(tabla([
    ["", "Con propuesta del SIG", "Campo primero"],
    ["Cómo llega", "El SIG ya dibujó el límite y unos sitios de siembra.", "Sin sitios del SIG. A veces con el límite y con una capa de apoyo, a veces sin nada."],
    ["Qué se hace en terreno", "Confirmar, corregir o rechazar cada sitio, y revisar el límite.", "Trazar el límite (si falta) y dibujar los sitios, o usar las áreas de la capa de apoyo."],
    ["Cómo se reconoce", "El mapa dice «N sitio(s) de siembra».", "Etiqueta «Se delimita en terreno» en la lista y recuadro «Campo primero» en la ficha."],
    ["Después", "El SIG revisa en la oficina lo que hizo campo.", "El SIG confirma en la oficina lo que dibujó campo."],
], [1.35 * inch, (ANCHO - 1.35 * inch) / 2, (ANCHO - 1.35 * inch) / 2]))
H.append(Spacer(1, 12))
H.append(p("Palabras que vas a ver", H2))
H.append(tabla([
    ["Palabra", "Qué es"],
    ["Sitio de siembra", "El pedazo del predio donde se va a sembrar. Cada sitio lleva su tipo de proyecto y su caracterización biofísica."],
    ["Tipo de proyecto", "Ley del Árbol, Mercado voluntario de carbono o Ganadería sostenible. Lo pone quien está en el predio."],
    ["Límite del predio", "El lindero de la finca. Línea blanca punteada en el mapa."],
    ["Capa de apoyo", "Áreas de referencia en el mapa (por ejemplo, las elegibles para Ley del Árbol). Se pueden usar como sitio o rechazar."],
    ["Descargar para trabajar", "Bajar al celular todo lo del predio, incluida la encuesta y la evaluación que ya estén en la nube, para trabajarlo sin señal."],
    ["Sincronizar", "Subir a la base del proyecto lo que está guardado en el celular."],
    ["Predio de práctica", "Predio de mentiras para capacitarse. Nada de lo que se hace ahí se sube."],
], [1.7 * inch, ANCHO - 1.7 * inch]))
H.append(PageBreak())

# 1. Entrar
H.append(KeepTogether(seccion("1", "Instalar y entrar con tu PIN") + [par("01-entrada.jpg", "Elige tu nombre en la lista.", "02-crear-pin.jpg", "La primera vez, creas tu PIN.")]))
H.append(pasos([
    "Abre <b>app-campo-gz5f.vercel.app</b> en Chrome, en el celular, e instálala con <b>Instalar app</b> (abajo en el inicio) "
    "o desde el menú de Chrome, <b>Agregar a pantalla de inicio</b>.",
    "Toca tu nombre en la lista.",
    "<b>La primera vez</b> creas tu PIN: 4 números, dos veces. Es el que vas a usar si entras desde otro celular.",
    "Las siguientes veces solo escribes tu PIN. En ese celular la sesión queda abierta: no lo vuelve a pedir.",
]))
H.append(consejo("Tu nombre queda en cada formulario que llenas. Si no apareces en la lista o se te olvidó el PIN, avísale a administración: "
                 "te lo dejan en blanco y creas uno nuevo. No compartas el PIN."))
H.append(Spacer(1, 6))
H.append(consejo("Si le prestas el celular a otra persona, usa <b>Cambiar de persona</b> (abajo en el inicio). Lo que no se haya subido se conserva.", "Celular compartido"))
H.append(PageBreak())

# 2. Inicio y listas
H += seccion("2", "El inicio y las listas de predios")
H.append(fila("03-inicio.jpg", [
    p("El inicio tiene cuatro botones:"),
    pasos([
        "<b>Priorizados para Ley del Árbol:</b> los predios que hay que visitar primero, en el orden acordado.",
        "<b>Otros predios:</b> todos los demás que jurídica tiene registrados.",
        "<b>Mis respuestas:</b> lo que ya subiste, para verlo o bajarlo al celular (capítulo 8).",
        "<b>Sincronizar:</b> dice cuántos predios tienen cambios por subir (capítulo 8).",
    ], numerados=False),
    Spacer(1, 6),
    p("Arriba a la derecha está el estado de la señal. Abajo: <b>Instalar app</b>, <b>Buscar actualización</b>, "
      "<b>Manual</b> (este mismo manual, que se ve sin señal), <b>Practicar</b> y <b>Cambiar de persona</b>."),
    consejo("Cuando haya una versión nueva aparece una barra con el botón <b>Actualizar</b>. Púlsalo con señal: no se pierde nada."),
]))
H.append(fila("04-priorizados.jpg", [
    p("Cada tarjeta muestra el predio, el propietario, el municipio y la vereda. Las etiquetas:"),
    pasos([
        "<b>Lo tiene Otra · 9 dic:</b> otra persona lo descargó para trabajarlo y todavía no ha sincronizado (capítulo 3).",
        "<b>Descargado:</b> ya está en tu celular, listo para trabajar sin señal.",
        "<b>Por sincronizar:</b> tiene cambios tuyos que no se han subido.",
        "<b>En el celular:</b> lo abriste, pero no lo descargaste completo.",
        "<b>Se delimita en terreno:</b> predio «campo primero» (capítulo 6).",
    ], numerados=False),
    Spacer(1, 6),
    p("Busca por predio, propietario o vereda."),
]))

# 3. Ficha y descargar
H += seccion("3", "La ficha del predio y «Descargar para trabajar»")
H.append(fila("05-predio.jpg", [
    p("La ficha tiene, de arriba abajo:"),
    pasos([
        "<b>Descargar para trabajar</b> (ver abajo).",
        "<b>Datos del SIG</b> y <b>Actualizar desde el SIG</b>: trae los cambios que el SIG hizo en la oficina. Primero muestra qué cambió y "
        "nada se modifica hasta que confirmes; lo que ya hiciste en campo no se pierde.",
        "<b>Mapa del predio</b>, <b>Evaluación de campo</b> y <b>Encuesta socioeconómica</b>, con su avance.",
        "Si ya hay una evaluación o encuesta en la nube, dice cuánto lleva («En la nube: 18 %») y la puedes <b>Ver</b>.",
    ], numerados=False),
]))
H.append(fila("06-predio-descargado.jpg", [
    p("<b>Descargar para trabajar</b> baja al celular el mapa y la evaluación y la encuesta que ya estén en la nube, de quien sea. "
      "Desde ese momento el predio <b>abre sin señal</b> y la ficha dice «Descargado el…: se puede trabajar sin señal»."),
    pasos([
        "Hazlo <b>antes de salir</b>, con buena señal, para cada predio que vas a visitar.",
        "Si alguien sincronizó después, pulsa <b>Volver a descargar</b> para traer lo último.",
    ], numerados=False),
    consejo("Si no descargaste un predio y en el lugar la señal es débil, el formulario se abre igual a los 10 segundos: "
            "lo que llenes se junta con lo de la nube al sincronizar."),
]))
H.append(fila("07-predio-tomado.jpg", [
    p("Cuando otra persona descargó el predio y no ha sincronizado, la lista y la ficha lo dicen: <b>«Lo tiene Otra Persona desde el 9 dic»</b>. "
      "Puedes descargarlo igual: la app te pide confirmar. El aviso se quita cuando esa persona sincroniza."),
    p("<b>Si dos personas trabajan el mismo predio</b>, cada una sube solo lo que cambió en su celular: no se borran las respuestas de la otra. "
      "Si las dos responden la <b>misma pregunta</b>, queda la del último que sincronice."),
    consejo("Antes de descargar un predio que tiene otra persona, hablen y repártanse el trabajo."),
]))

# 4. Mapa con propuesta del SIG
H.append(KeepTogether(seccion("4", "El mapa: predio con propuesta del SIG") + [fila("08-sig-sitios.jpg", [
    p("En el mapa satelital:"),
    pasos([
        "<b>Línea blanca punteada:</b> el límite del predio.",
        "<b>Polígonos naranja:</b> sitios por verificar.",
        "<b>Línea celeste punteada:</b> los predios vecinos, solo como referencia (el botón de abajo los oculta).",
        "<b>Barra de arriba:</b> dónde estás. «Dentro del Sitio 1» o «A 26 m al NE del Sitio 1», con la precisión del GPS.",
        "<b>Botones:</b> centrar en tu ubicación, <b>+</b> para dibujar un sitio y la huella para trazarlo caminando.",
    ], numerados=False),
    Spacer(1, 6),
    p("Abajo hay dos pestañas: <b>Sitios de siembra</b> y <b>Límite del predio</b>."),
])]))
H.append(fila("09-sig-sitio.jpg", [
    p("Toca un sitio en el mapa o en la lista:"),
    pasos([
        "Elige el <b>tipo de proyecto</b>: Ley del Árbol, Mercado voluntario de carbono o Ganadería sostenible. Sin él no se puede confirmar.",
        "<b>Confirmar:</b> el sitio está bien como lo dibujó el SIG.",
        "<b>Corregir límite:</b> el sitio sirve, pero su borde no es ese.",
        "<b>Rechazar:</b> no sirve para sembrar. Pide el motivo.",
    ], numerados=False),
    Spacer(1, 6),
    p("Puedes dejar observaciones. Colores: verde confirmado, azul corregido, turquesa dibujado en campo, rojo rechazado y naranja por verificar."),
]))
H.append(par("10-sig-confirmado.jpg", "Confirmado, con su tipo de proyecto.", "12-sig-rechazar.jpg", "Rechazar pide el motivo (obligatorio)."))
H.append(p("Un cambio que todavía no sincronizas se puede deshacer con <b>Deshacer este cambio</b>. El motivo del rechazo lo lee el SIG en la oficina."))
H.append(Spacer(1, 10))
H.append(fila("13-sig-corregir.jpg", [
    p("Para corregir el borde:"),
    pasos([
        "Arrastra un vértice (los círculos blancos) para moverlo.",
        "Tócalo para quitarlo, o toca una línea para agregar uno.",
        "La sombra gris muestra cómo estaba antes.",
        "Pulsa <b>Guardar</b>.",
    ]),
    consejo("Una corrección guardada no se pierde aunque después pulses Confirmar: el sitio queda como corregido."),
]))
H.append(fila("14-sig-limite.jpg", [
    p("En la pestaña <b>Límite del predio</b> se revisa el lindero de la finca:"),
    pasos([
        "Toca el límite y elige <b>Confirmar</b> o <b>Corregir lindero</b>.",
        "Si el predio tiene otro pedazo, dibújalo con <b>+</b> o trázalo caminando.",
    ]),
    Spacer(1, 4),
    p("Mientras trabajas el límite, los sitios se ven tenues para que no estorben."),
]))

# 5. Caracterización biofísica
H += seccion("5", "La caracterización biofísica de cada sitio",
             "Cobertura, suelo y acceso se llenan <b>por sitio</b>, desde el mapa, con el sitio a la vista. "
             "Se habilita cuando el sitio está confirmado, corregido o dibujado en campo.")
H.append(fila("11-caracterizacion.jpg", [
    pasos([
        "En el mapa, toca el sitio y pulsa <b>Caracterización biofísica</b>.",
        "Llena las tres pestañas: <b>Cobertura</b>, <b>Suelo</b> y <b>Acceso</b>. Se guarda sola mientras llenas.",
        "En las fotos, <b>Tomar foto</b> abre la cámara y <b>Galería</b> deja escoger una que ya tomaste.",
        "Pulsa <b>Listo</b> o <b>Volver al mapa</b> para seguir con el siguiente sitio.",
    ]),
    Spacer(1, 6),
    p("La lista de sitios dice cuáles faltan por caracterizar, y la ficha del predio muestra «N de M sitios caracterizados»."),
    consejo("Si rechazas un sitio después de caracterizarlo, esos datos no se pierden: quedan marcados como rechazados."),
]))

# 6. Campo primero
H.append(KeepTogether(seccion("6", "El mapa: predio «campo primero»",
             "Estos predios llegan sin sitios del SIG: en la visita se traza el límite, si falta, y se dibujan los sitios. "
             "Después el SIG los confirma en la oficina.") + [
    par("15-campo-primero-predio.jpg", "La ficha lo avisa en el primer recuadro.",
        "16-campo-primero-mapa.jpg", "El mapa, con la capa de apoyo y su leyenda."),
]))
H.append(fila("17-capa-apoyo.jpg", [
    p("<b>Capa de apoyo.</b> Si el predio la tiene, sus áreas se ven de color (amarillo Ley del Árbol, lila mercado de carbono) con su leyenda. "
      "Toca un área:"),
    pasos([
        "El tipo de proyecto viene sugerido; cámbialo si en terreno es otro.",
        "<b>Usar como sitio:</b> el área queda como sitio de siembra, tal cual.",
        "<b>Ajustar y usar:</b> corriges el borde antes de usarla.",
        "<b>Rechazar:</b> no sirve; pide el motivo.",
    ], numerados=False),
    Spacer(1, 4),
    p("El botón de capas (azul) la oculta o la muestra."),
]))
H.append(KeepTogether([par("18-dibujando.jpg", "Dibujar: toca cada esquina del sitio.", "19-sitio-dibujado.jpg", "El sitio queda «Dibujada en campo».", ancho=1.4 * inch),
                        pasos([
    "Pulsa <b>+</b> (o <b>En el mapa</b> si todavía no hay sitios).",
    "Toca el mapa en cada esquina del sitio y cierra tocando el primer punto.",
    "Elige el tipo de proyecto y llena su caracterización biofísica.",
])]))
H.append(Spacer(1, 10))
H.append(fila("20-trazar-caminando.jpg", [
    p("<b>Trazar caminando</b> sirve para el límite o para un sitio cuando el satelital no deja ver bien:"),
    pasos([
        "Pulsa la huella y camina el borde. Con <b>Grabar el recorrido al caminar</b> marcado, el recorrido se graba solo.",
        "<b>Marcar punto</b> agrega una esquina exacta. La flecha quita el último punto.",
        "<b>Pausa</b> guarda el trazado para mirar otra zona; la huella lo <b>Reanuda</b> donde ibas, aunque se cierre la app.",
        "Con 3 puntos o más, pulsa <b>Cerrar y guardar</b>.",
    ]),
    consejo("Mira la precisión (±m). Si pasa de 20 m no se graba: quédate quieto unos segundos. Mientras trazas, la pantalla queda encendida."),
]))

# 7. Formularios
H.append(KeepTogether(seccion("7", "Evaluación de campo y encuesta socioeconómica") + [par("21-evaluacion.jpg", "Evaluación de campo (5 pasos).", "22-encuesta.jpg", "Encuesta socioeconómica (8 secciones).")]))
H.append(pasos([
    "La <b>evaluación de campo</b> tiene 5 pasos: identificación, cartografía social, <b>sitios</b> (dice cómo va la caracterización de cada uno "
    "y lleva al mapa), riesgos y firmas. Quien evalúa es quien entró a la app.",
    "La <b>encuesta socioeconómica</b> tiene 8 secciones. Empieza por la <b>autorización de datos personales</b> (Ley 1581): pregúntala siempre.",
    "Avanza con <b>Siguiente</b>. Cada paso queda guardado en el celular: puedes salir y volver.",
    "Donde se pide una foto, elige <b>Tomar foto</b> (cámara) o <b>Galería</b> (una foto que ya está en el celular).",
    "Hay <b>una sola</b> evaluación y una sola encuesta por predio. Si ya hay una en la nube, se continúa esa: no se crea otra.",
], numerados=False))
H.append(PageBreak())

# 8. Mis respuestas y sincronizar
H += seccion("8", "Sincronizar, Mis respuestas y trabajar sin señal")
H.append(fila("24-sincronizar.jpg", [
    p("Todo lo que haces queda guardado en el celular. Para subirlo:"),
    pasos([
        "Con señal, entra a <b>Sincronizar</b>. Aparece cada predio con lo que tiene por subir.",
        "Marca los predios y pulsa <b>Sincronizar N predio(s)</b>, o <b>Sincronizar todo</b>.",
        "Si alguno dice <b>No se pudo subir</b>, sigue guardado: vuelve a intentarlo con mejor señal.",
    ]),
    Spacer(1, 4),
    p("La app no sube nada sola: sincroniza tú cuando tengas buena señal. Al sincronizar, el predio deja de decir «Lo tiene…»."),
    consejo("No borres la app ni los datos de Chrome mientras haya cambios por subir: se perderían.", "Importante"),
]))
H.append(fila("23-mis-respuestas.jpg", [
    p("<b>Mis respuestas</b> muestra lo que ya subiste, por predio, con el porcentaje de preguntas respondidas."),
    pasos([
        "El ojo la abre para <b>verla</b>.",
        "<b>Descargar</b> la baja al celular para seguir llenándola; al sincronizar se actualiza esa misma.",
        "<b>En el celular</b> quiere decir que ya está en este celular.",
    ], numerados=False),
    Spacer(1, 4),
    p("Necesita señal. Sirve, por ejemplo, para seguir en un celular nuevo lo que empezaste en otro."),
]))
H.append(fila("27-sin-senal.jpg", [
    p("<b>Sin señal</b> se trabaja igual en los predios descargados: mapa, GPS, formularios y caracterización. "
      "Lo que necesita internet (Mis respuestas, Descargar, Actualizar desde el SIG, Sincronizar) espera a que haya señal."),
    consejo("El fondo satelital solo se ve en las partes del mapa que ya se cargaron con señal. Antes de salir, abre el mapa de cada predio con señal "
            "y recórrelo con el dedo. Los polígonos y el GPS funcionan siempre."),
]))

# 9. Práctica
H.append(PageBreak())
H += seccion("9", "Practicar antes de ir a campo",
             "En el inicio, <b>Practicar</b> abre dos predios de mentiras: nada de lo que se haga ahí se sube. "
             "Se arman alrededor de donde estés, según el GPS, para poder caminarlos en la capacitación.")
H.append(fila("25-practica.jpg", [
    pasos([
        "<b>Práctica · Verificar al SIG:</b> límite y 3 sitios propuestos para confirmar, corregir o rechazar.",
        "<b>Práctica · Campo primero:</b> sin límite ni sitios, con una capa de apoyo de ejemplo.",
    ], numerados=False),
    Spacer(1, 6),
    p("Dentro de cada uno, <b>Empezar de nuevo</b> borra lo hecho (sitios, límite, evaluación y encuesta) y lo deja como nuevo para la siguiente persona."),
]))
H.append(KeepTogether([p("Ejercicios sugeridos", H2), tabla([
    ["Práctica · Verificar al SIG", "Práctica · Campo primero"],
    ["1. Ubícate con el GPS: mira la barra de arriba.<br/>2. Confirma el Sitio 1 como Ley del Árbol.<br/>3. Llena su caracterización biofísica.<br/>"
     "4. Corrige el Sitio 2 moviendo un vértice.<br/>5. Rechaza el Sitio 3 con un motivo.<br/>6. Confirma el límite.<br/>7. Llena la evaluación de campo.",
     "1. Traza el límite caminando: prueba Pausa y Reanudar.<br/>2. Usa un área de la capa de apoyo como sitio.<br/>"
     "3. Dibuja otro sitio con +.<br/>4. Llena la evaluación y la encuesta.<br/>5. Pulsa Empezar de nuevo."],
], [ANCHO / 2, ANCHO / 2])]))
H.append(PageBreak())

# 10. Problemas frecuentes
H += seccion("10", "Problemas frecuentes")
H.append(tabla([
    ["Lo que pasa", "Qué hacer"],
    ["No aparezco en la lista o se me olvidó el PIN", "Avísale a administración: te agregan o te dejan el PIN en blanco para que crees uno nuevo."],
    ["«PIN incorrecto»", "Después de 5 intentos fallidos la app espera 5 minutos. Revisa que sea el tuyo y vuelve a intentar."],
    ["«Permiso de ubicación denegado»", "Activa la ubicación del celular y dale permiso a Chrome (o a la app instalada) en los ajustes."],
    ["Se queda en «Buscando señal GPS…»", "Sal a cielo abierto y espera. La precisión mejora si te quedas quieto."],
    ["Un formulario tarda en abrir", "Con señal débil espera hasta 10 segundos y se abre igual. Para que no pase, descarga el predio antes de salir."],
    ["No aparece un predio en la lista", "Abre la lista con señal para que se actualice. Si sigue sin salir, jurídica todavía no lo ha registrado."],
    ["El predio dice «Lo tiene…»", "Otra persona lo está trabajando y no ha sincronizado. Hablen antes de descargarlo."],
    ["Un sitio dice «Retirada por el SIG»", "El SIG lo quitó en la oficina. Si ya tenía trabajo de campo, ese trabajo se conserva."],
    ["«No se pudo subir» al sincronizar", "Sigue guardado. Vuelve a sincronizar con buena señal; si se repite, avisa con una captura de pantalla."],
    ["Aparece la barra «Actualizar»", "Hay una versión nueva. Púlsala con señal: no se pierde nada de lo guardado."],
    ["Cambié de celular", "Sincroniza en el celular viejo antes de cambiar. En el nuevo, entra con tu nombre y PIN y baja lo tuyo desde Mis respuestas."],
], [2.2 * inch, ANCHO - 2.2 * inch]))
H.append(Spacer(1, 14))
H.append(p("Este manual se rehace con los archivos de <b>app_campo/manual</b> (servidor de ejemplo, capturas y este generador) "
           "cada vez que cambie la app.", PIE))

doc = BaseDocTemplate(OUT, pagesize=letter, leftMargin=MARGEN, rightMargin=MARGEN, topMargin=0.7 * inch, bottomMargin=0.85 * inch,
                      title="App de Campo · Manual de usuario", author="Amazonía Emprende", subject="Manual de usuario de la app de campo")
marco = Frame(MARGEN, 0.85 * inch, ANCHO, PAGE_H - 0.7 * inch - 0.85 * inch, id="marco", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
doc.addPageTemplates([
    PageTemplate(id="portada", frames=[marco], onPage=portada),
    PageTemplate(id="contenido", frames=[marco], onPage=pie_pagina),
])
doc.build(H)
print("escrito", OUT)

# ── Copia para la app: páginas como imagen (se ven sin señal) y el PDF para descargar ──
# La app las muestra en /manual (src/pages/Manual.tsx). Android no abre un PDF dentro de la
# app instalada (lo manda a descargar), por eso las páginas van como imágenes.
import fitz, shutil
from PIL import Image
APP = os.path.dirname(AQUI)
DESTINO_IMG = os.path.join(APP, "src", "assets", "manual")
os.makedirs(DESTINO_IMG, exist_ok=True)
for f in os.listdir(DESTINO_IMG):
    if f.endswith(".webp"):
        os.remove(os.path.join(DESTINO_IMG, f))
pdf = fitz.open(OUT)
for n, pagina in enumerate(pdf, start=1):
    pix = pagina.get_pixmap(dpi=150)
    Image.frombytes("RGB", (pix.width, pix.height), pix.samples).save(
        os.path.join(DESTINO_IMG, f"pagina-{n:02d}.webp"), "WEBP", quality=72, method=6)
os.makedirs(os.path.join(APP, "public", "descargas"), exist_ok=True)
shutil.copyfile(OUT, os.path.join(APP, "public", "descargas", "Manual_App_Campo.pdf"))
print("copiado a la app:", len(pdf), "páginas")
