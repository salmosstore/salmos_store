/* Guiones con indicaciones, imágenes y movimientos por toma. */
window.SalmosStories=[
  {
    "id": "cabina",
    "title": "La cabina SALMOS",
    "icon": "✦",
    "kind": "IA + montaje",
    "need": "Modelo liso, frente estampado, espalda estampada y gorra opcional.",
    "shots": [
      {
        "title": "Entrada",
        "direction": "El modelo camina de frente hacia una cabina. Generá un clip corto con la prenda lisa.",
        "template": "clean",
        "method": "IA: caminata",
        "imagePrompt": "Vista frontal de cuerpo entero de la misma persona de la referencia, con una remera lisa. Está frente a una cabina fotográfica al fondo, con cortina oscura y bordes dorados. Pasillo de estudio, luz cálida suave, piso visible y espacio delante para caminar. Cámara a la altura del pecho.",
        "prompt": "La persona con remera lisa da dos pasos lentos hacia la cabina fotográfica. Toma frontal, movimiento natural, cámara fija y sin texto generado.",
        "promptEn": "A person wearing a plain t-shirt walks slowly toward a photo booth. Front view, two steps only, realistic movement, fixed camera, no printed text."
      },
      {
        "title": "Dentro de la cabina",
        "direction": "La cabina tapa la transformación. Usá un destello o una transición corta. El rótulo SALMOS se agrega como texto en el editor.",
        "template": "spotlight",
        "method": "Montaje",
        "imagePrompt": "Vista frontal de la misma cabina fotográfica, con la cortina cerrada y una luz cálida que se filtra por los bordes. Conservá el encuadre, el piso y la iluminación de la toma anterior. Dejá libre el cartel superior para agregar SALMOS en el editor.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "Sale con su diseño",
        "direction": "Usá la foto estampada como referencia de un clip corto. Si las letras se deforman, reemplazá el cierre por la imagen original.",
        "template": "pulse",
        "method": "IA: salida",
        "imagePrompt": "La misma persona de la entrada sale de la cabina y mira a cámara. Usá la foto de la remera estampada como referencia exacta de prenda, color y diseño. Plano frontal de cuerpo entero, cortina abierta detrás y misma luz cálida.",
        "prompt": "La misma persona sale, da un paso corto y sonríe suavemente. Conservá la ropa, la estampa y el rostro de la referencia. Cámara fija.",
        "promptEn": "A person takes one small step forward and smiles gently. Keep the exact garment, printed artwork and face unchanged. Short fixed-camera shot."
      },
      {
        "title": "Frente y espalda",
        "direction": "Cargá tu imagen de espalda. Una toma separada conserva mejor el diseño que pedirle a la IA un reflejo exacto.",
        "template": "zoom",
        "method": "Foto real o IA suave",
        "imagePrompt": "Foto de cuerpo entero desde atrás de la misma persona, con el dorso real de la remera estampada. Que se vea toda la estampa de espalda. Misma cabina, luz y distancia de cámara que en el frente.",
        "prompt": "Vista de espalda de la misma persona con la prenda de referencia. Movimiento natural muy leve. Conservá intacta la estampa del dorso.",
        "promptEn": "Back view of the same model wearing the reference garment. Very subtle natural movement. Preserve the exact back print."
      },
      {
        "title": "Cierre en espejo",
        "direction": "Combiná el frente y el dorso con Espejo doble. El reflejo es una composición de tus dos fotos.",
        "template": "mirror",
        "method": "Montaje con tus fotos",
        "imagePrompt": "Prepará dos fotos verticales de la misma persona, una de frente y otra de espalda. Mismo tamaño, distancia, luz y postura, usando las estampas de las fotos reales. Dejá margen alrededor para montar las dos vistas en Espejo doble.",
        "prompt": "",
        "promptEn": ""
      }
    ]
  },
  {
    "id": "espejo",
    "title": "El espejo revela la espalda",
    "icon": "♡",
    "kind": "Sin IA",
    "need": "Dos imágenes terminadas: frente y dorso.",
    "shots": [
      {
        "title": "De frente",
        "direction": "Cargá el frente estampado.",
        "template": "clean",
        "method": "Foto real",
        "imagePrompt": "Foto de frente del modelo con la prenda estampada, de cuerpo entero y en un estudio sencillo. Estampa nítida y cámara recta.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "La otra cara",
        "direction": "Elegí Espejo doble y cargá la espalda. Cada lado conserva su imagen original.",
        "template": "mirror",
        "method": "Foto real",
        "imagePrompt": "Foto de espalda del mismo modelo con idéntico encuadre e iluminación. Mostrá el diseño real del dorso y dejá margen a los lados para la composición en espejo.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "El detalle",
        "direction": "Acercá el foco exactamente a la estampa.",
        "template": "zoom",
        "method": "Foto real",
        "imagePrompt": "Primer plano nítido de la estampa real. Que se aprecie el dibujo y la textura de la tela, con luz suave y sin recortar el motivo.",
        "prompt": "",
        "promptEn": ""
      }
    ]
  },
  {
    "id": "regalo",
    "title": "Una caja que guarda una idea",
    "icon": "❀",
    "kind": "IA + montaje",
    "need": "Caja, producto estampado y una foto de detalle.",
    "shots": [
      {
        "title": "El regalo",
        "direction": "Clip corto de una caja abriéndose; podés grabarlo con el celular.",
        "template": "clean",
        "method": "Clip propio o IA",
        "imagePrompt": "Caja de regalo cerrada sobre una mesa clara, con papel de seda asomando y espacio para la apertura. Encuadre fijo a tres cuartos, luz cálida.",
        "prompt": "Una caja se abre lentamente sobre la mesa. Luz suave, cámara fija y sin texto.",
        "promptEn": "A gift box opens slowly on a table. Soft light, fixed camera, no text."
      },
      {
        "title": "Lo que contiene",
        "direction": "El producto aparece con un fundido suave.",
        "template": "pulse",
        "method": "Foto real",
        "imagePrompt": "La misma caja de regalo abierta vista a tres cuartos, con la prenda de referencia doblada y el diseño visible sobre el papel de seda.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "Hecho para vos",
        "direction": "Revelá la estampa y cerrá con un detalle.",
        "template": "pencil",
        "method": "Foto y PNG",
        "imagePrompt": "Detalle cercano del producto real junto a la caja abierta. La estampa ocupa el centro y la textura se ve con claridad.",
        "prompt": "",
        "promptEn": ""
      }
    ]
  },
  {
    "id": "portal",
    "title": "Atravesar un portal de color",
    "icon": "✧",
    "kind": "IA + montaje",
    "need": "Foto lisa, producto terminado y clip de un portal.",
    "shots": [
      {
        "title": "Antes de entrar",
        "direction": "Mostrá la prenda lisa.",
        "template": "clean",
        "method": "Foto real",
        "imagePrompt": "La persona de referencia de cuerpo entero, con la remera lisa, a la izquierda de un estudio con fondo neutro. Dejá espacio para el portal.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "El portal",
        "direction": "Un destello de color cubre el cambio.",
        "template": "spotlight",
        "method": "Clip propio o IA",
        "imagePrompt": "Portal circular de luz rosa suave en el mismo estudio, sin personas. Partículas discretas, luz parecida a la toma anterior y espacio alrededor del círculo.",
        "prompt": "Aparece un portal circular de luz rosa suave, con partículas discretas. Cámara fija, sin personas ni texto.",
        "promptEn": "A soft pink circular light portal appears, elegant particles, fixed camera, no person and no text."
      },
      {
        "title": "Nueva identidad",
        "direction": "Mostrá la composición estampada con aparición suave.",
        "template": "pulse",
        "method": "Foto real",
        "imagePrompt": "La misma persona vestida con la remera estampada real, en el mismo estudio. Mantené el encuadre anterior y dejá el portal al fondo si está en la referencia.",
        "prompt": "",
        "promptEn": ""
      }
    ]
  },
  {
    "id": "trazo",
    "title": "La idea sale del lápiz",
    "icon": "✎",
    "kind": "Sin IA",
    "need": "Base lisa y estampa transparente.",
    "shots": [
      {
        "title": "Una idea",
        "direction": "Revelá la estampa con Lápiz SALMOS. Ajustá cuándo empieza y cuánto tarda.",
        "template": "pencil",
        "method": "Foto y PNG",
        "imagePrompt": "Remera lisa de frente en percha o sobre el modelo de referencia, centrada, sin letras. Dejá libre la zona del pecho para colocar el PNG.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "De cerca",
        "direction": "El foco sigue al diseño.",
        "template": "zoom",
        "method": "Foto real",
        "imagePrompt": "Acercamiento al pecho de la misma remera con la estampa de referencia, luz pareja para ver el trazo y el tejido.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "El resultado",
        "direction": "Mostrá la prenda completa.",
        "template": "clean",
        "method": "Foto real",
        "imagePrompt": "Foto de la prenda ya estampada completa, con el mismo frente, color y encuadre de la primera toma.",
        "prompt": "",
        "promptEn": ""
      }
    ]
  },
  {
    "id": "pincel",
    "title": "Pinceladas de identidad",
    "icon": "❀",
    "kind": "Sin IA",
    "need": "Base lisa y estampa transparente.",
    "shots": [
      {
        "title": "Primera pasada",
        "direction": "Ajustá las pasadas del pincel.",
        "template": "brush",
        "method": "Foto y PNG",
        "imagePrompt": "Foto de frente de la prenda lisa con espacio en el pecho para revelar la estampa como capa. Fondo neutro y encuadre fijo.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "Antes y después",
        "direction": "La misma prenda cambia de lisa a estampada.",
        "template": "before",
        "method": "Foto y PNG",
        "imagePrompt": "Dos fotos del mismo frente, una con la prenda lisa y otra estampada. Igual posición, tamaño y luz para que el cambio coincida.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "Una pieza tuya",
        "direction": "Cierre con el producto completo.",
        "template": "clean",
        "method": "Foto real",
        "imagePrompt": "Foto final de la prenda completa ya estampada. Luz equilibrada y espacio alrededor para que se vea la silueta.",
        "prompt": "",
        "promptEn": ""
      }
    ]
  },
  {
    "id": "chasquido",
    "title": "Un chasquido y aparece",
    "icon": "✦",
    "kind": "Clip + montaje",
    "need": "Video de una mano y producto liso/estampado.",
    "shots": [
      {
        "title": "La señal",
        "direction": "Grabá una mano haciendo un chasquido.",
        "template": "clean",
        "method": "Clip propio",
        "imagePrompt": "Primer plano lateral de una mano preparada para chasquear sobre un fondo liso. Dedos completos y margen para el movimiento.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "La transformación",
        "direction": "Hacé coincidir la aparición con el sonido.",
        "template": "wipe",
        "method": "Foto y PNG",
        "imagePrompt": "Foto de la prenda lisa con el mismo encuadre de la prenda estampada. Luz pareja y espacio limpio para colocar el PNG al ritmo del chasquido.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "Mirá el detalle",
        "direction": "Acercamiento sobre la estampa.",
        "template": "zoom",
        "method": "Foto real",
        "imagePrompt": "Detalle del diseño en la tela de la toma anterior. Conservá las letras y colores del diseño de referencia.",
        "prompt": "",
        "promptEn": ""
      }
    ]
  },
  {
    "id": "percha",
    "title": "La percha cambia de estilo",
    "icon": "♡",
    "kind": "Sin IA",
    "need": "Dos o más prendas con el mismo encuadre.",
    "shots": [
      {
        "title": "Primer estilo",
        "direction": "Cargá el primer color o diseño.",
        "template": "slide",
        "method": "Foto real",
        "imagePrompt": "Primera prenda de la colección en percha de madera. Encuadre frontal, fondo neutro y toda la prenda visible.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "Otra posibilidad",
        "direction": "Usá el mismo encuadre para la segunda prenda.",
        "template": "slide",
        "method": "Foto real",
        "imagePrompt": "Segunda prenda de la colección en la misma percha y a la misma distancia. Mantené la luz y el fondo.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "Elegí el tuyo",
        "direction": "Mostrá una última variante.",
        "template": "clean",
        "method": "Foto real",
        "imagePrompt": "Tercera prenda en la misma percha con proporciones y composición idénticas a las anteriores. Mostrá su diseño real.",
        "prompt": "",
        "promptEn": ""
      }
    ]
  },
  {
    "id": "luz",
    "title": "La luz descubre el mensaje",
    "icon": "✧",
    "kind": "Sin IA",
    "need": "Producto estampado.",
    "shots": [
      {
        "title": "Un destello",
        "direction": "El halo recorre el producto.",
        "template": "spotlight",
        "method": "Foto real",
        "imagePrompt": "Producto estampado centrado sobre fondo oscuro suave, con una luz de estudio lateral. Reservá lugar para animar el halo.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "El mensaje",
        "direction": "Marcá el foco sobre el texto o el dibujo.",
        "template": "zoom",
        "method": "Foto real",
        "imagePrompt": "Detalle frontal nítido del mensaje de la estampa en el mismo producto. Luz suficiente para que se lean las letras.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "La prenda completa",
        "direction": "Cierre simple.",
        "template": "clean",
        "method": "Foto real",
        "imagePrompt": "Foto completa del producto, con el mismo fondo y un halo suave detrás. Estampa real y espacio alrededor.",
        "prompt": "",
        "promptEn": ""
      }
    ]
  },
  {
    "id": "pasarela",
    "title": "Una pequeña pasarela SALMOS",
    "icon": "❀",
    "kind": "IA + montaje",
    "need": "Frente y espalda del mismo modelo.",
    "shots": [
      {
        "title": "Dos pasos",
        "direction": "Generá una caminata corta.",
        "template": "clean",
        "method": "IA: caminata",
        "imagePrompt": "Foto frontal de cuerpo entero del modelo con la prenda de referencia. Pies y piso visibles, pasarela simple, fondo neutro y espacio delante.",
        "prompt": "El modelo da dos pasos lentos hacia la cámara, sobre fondo liso. Movimiento de tela natural. Conservá el rostro y la prenda.",
        "promptEn": "The model takes two slow steps toward the camera, plain background, natural clothing movement, preserve the face and garment."
      },
      {
        "title": "La espalda",
        "direction": "Una toma separada del dorso evita inventar la estampa trasera.",
        "template": "clean",
        "method": "IA suave o foto real",
        "imagePrompt": "Foto desde atrás del mismo modelo con el dorso real de la prenda. Mantené altura de cámara, luz y piso.",
        "prompt": "Vista desde atrás. Sólo una respiración leve y natural. Conservá exactamente la estampa de la prenda.",
        "promptEn": "Back view, gentle breathing only, preserve the exact printed garment."
      },
      {
        "title": "El diseño real",
        "direction": "Terminá con la foto original del producto.",
        "template": "zoom",
        "method": "Foto real",
        "imagePrompt": "Primer plano del producto real en el modelo. Usá el diseño de referencia y conservá el encuadre recto para mostrarlo con claridad.",
        "prompt": "",
        "promptEn": ""
      }
    ]
  },
  {
    "id": "familia",
    "title": "Un mensaje que nos une",
    "icon": "♡",
    "kind": "Sin IA",
    "need": "Fotos de distintos productos de una misma colección.",
    "shots": [
      {
        "title": "Uno",
        "direction": "Primera prenda.",
        "template": "pulse",
        "method": "Foto real",
        "imagePrompt": "Primera prenda de la colección con su diseño real y fondo neutro cálido. Composición centrada y detalle legible.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "Dos",
        "direction": "Segunda prenda de la colección.",
        "template": "pulse",
        "method": "Foto real",
        "imagePrompt": "Segunda prenda de la misma colección, con su propio color y estampa. Misma distancia y luz que en la primera toma.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "Algo en común",
        "direction": "Taza, gorra u otro producto con el mismo mensaje.",
        "template": "polaroid",
        "method": "Foto real",
        "imagePrompt": "Taza, gorra u otro producto de la colección con el mismo mensaje. Ubicalo sobre una mesa clara y conservá los detalles de la referencia.",
        "prompt": "",
        "promptEn": ""
      }
    ]
  },
  {
    "id": "taza",
    "title": "De la remera a tu taza",
    "icon": "✦",
    "kind": "Sin IA",
    "need": "Remera y taza terminadas.",
    "shots": [
      {
        "title": "El mensaje",
        "direction": "Mostrá la estampa en la prenda.",
        "template": "zoom",
        "method": "Foto real",
        "imagePrompt": "Acercamiento a la estampa real de la remera, que se vea todo el mensaje con luz suave y fondo neutro.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "Otra forma de llevarlo",
        "direction": "Cambiá a la taza con un fundido.",
        "template": "slide",
        "method": "Foto real",
        "imagePrompt": "Foto de la taza de la misma colección con el diseño mirando a cámara. Fondo y luz parecidos a los de la toma de la remera.",
        "prompt": "",
        "promptEn": ""
      },
      {
        "title": "Tu combinación",
        "direction": "Cierre con tu producto favorito.",
        "template": "clean",
        "method": "Foto real",
        "imagePrompt": "Composición con la remera y la taza reales en un mismo encuadre, con ambos diseños visibles. Dejá espacio alrededor de los productos.",
        "prompt": "",
        "promptEn": ""
      }
    ]
  }
];
