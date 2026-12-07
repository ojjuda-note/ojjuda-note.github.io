"""Convert the published LiteIE curve predictor to a fixed 32x32 RGB LiteRT graph.
Call with epoth_199.pth and the destination .tflite. Requires numpy, flatbuffers and tflite.
Only the four checksum-pinned float arrays are read. No pickle code is executed.
"""
import hashlib
import sys
import zipfile
import flatbuffers
import numpy as np
import tflite as t

source, destination = sys.argv[1:]
with open(source, 'rb') as f:
    checkpoint = f.read()
if hashlib.sha1(f'blob {len(checkpoint)}\0'.encode() + checkpoint).hexdigest() != 'fcbb31522b4e45182b6d093019141bb91e46fa22':
    raise ValueError('Unexpected LiteIE checkpoint')
with zipfile.ZipFile(source) as archive:
    arrays = [np.frombuffer(archive.read(f'epoch_11/data/{i}'), '<f4') for i in range(4)]
for i, shape in [(0, (1,3,3,3)), (2, (3,1,3,3))]:
    arrays[i] = arrays[i].reshape(shape).transpose(0,2,3,1).copy()

b = flatbuffers.Builder(4096)
def offsets(start, entries):
    start(b, len(entries))
    for e in reversed(entries):
        b.PrependUOffsetTRelative(e)
    return b.EndVector()
def ints(items):
    return b.CreateNumpyVector(np.array(items, dtype=np.int32))
def tensor(name, shape, buf=0):
    n, s = b.CreateString(name), ints(shape)
    t.TensorStart(b)
    t.TensorAddName(b,n)
    t.TensorAddShape(b,s)
    t.TensorAddType(b,t.TensorType.FLOAT32)
    t.TensorAddBuffer(b,buf)
    tensors.append(t.TensorEnd(b))
    return len(tensors)-1
def op(code, inputs, output, kind=0, options=0):
    a, z = ints(inputs), ints([output])
    t.OperatorStart(b)
    t.OperatorAddOpcodeIndex(b,code)
    t.OperatorAddInputs(b,a)
    t.OperatorAddOutputs(b,z)
    t.OperatorAddBuiltinOptionsType(b,kind)
    if options:
        t.OperatorAddBuiltinOptions(b,options)
    ops.append(t.OperatorEnd(b))

buffers, tensors, ops, codes = [], [], [], []
t.BufferStart(b)
buffers.append(t.BufferEnd(b))
for array in arrays:
    data = b.CreateByteVector(array.tobytes())
    t.BufferStart(b)
    t.BufferAddData(b,data)
    buffers.append(t.BufferEnd(b))
for code in [t.BuiltinOperator.CONV_2D, t.BuiltinOperator.LEAKY_RELU, t.BuiltinOperator.TANH]:
    t.OperatorCodeStart(b)
    t.OperatorCodeAddBuiltinCode(b,code)
    t.OperatorCodeAddDeprecatedBuiltinCode(b,code)
    codes.append(t.OperatorCodeEnd(b))

current = tensor('rgb', [1,32,32,3])
for i,array in enumerate(arrays):
    tensor(['in_weights','in_bias','out_weights','out_bias'][i], array.shape, i+1)
for stage in range(3):
    for layer,channels in enumerate([1,3]):
        out = tensor(f'conv_{stage}_{layer}', [1,32,32,channels])
        t.Conv2DOptionsStart(b)
        t.Conv2DOptionsAddPadding(b,t.Padding.SAME)
        t.Conv2DOptionsAddStrideH(b,1)
        t.Conv2DOptionsAddStrideW(b,1)
        opt = t.Conv2DOptionsEnd(b)
        op(0,[current,1+2*layer,2+2*layer],out,t.BuiltinOptions.Conv2DOptions,opt)
        current = out
    out = tensor(f'features_{stage}' if stage<2 else 'curves', [1,32,32,3])
    if stage<2:
        t.LeakyReluOptionsStart(b)
        t.LeakyReluOptionsAddAlpha(b,.01)
        op(1,[current],out,t.BuiltinOptions.LeakyReluOptions,t.LeakyReluOptionsEnd(b))
    else:
        op(2,[current],out)
    current = out
inputs, outputs = ints([0]), ints([current])
ts, os = offsets(t.SubGraphStartTensorsVector,tensors), offsets(t.SubGraphStartOperatorsVector,ops)
t.SubGraphStart(b)
t.SubGraphAddTensors(b,ts)
t.SubGraphAddInputs(b,inputs)
t.SubGraphAddOutputs(b,outputs)
t.SubGraphAddOperators(b,os)
graph = t.SubGraphEnd(b)
graphs = offsets(t.ModelStartSubgraphsVector,[graph])
bc, oc = offsets(t.ModelStartBuffersVector,buffers), offsets(t.ModelStartOperatorCodesVector,codes)
t.ModelStart(b)
t.ModelAddVersion(b,3)
t.ModelAddOperatorCodes(b,oc)
t.ModelAddSubgraphs(b,graphs)
t.ModelAddBuffers(b,bc)
b.Finish(t.ModelEnd(b), file_identifier=b'TFL3')
with open(destination,'wb') as output:
    output.write(b.Output())
